// Bundled with calendar-alerts.mjs in the sync Lambda. Tokens never enter sync records.
function pushChanges(prior,next,helpers,now=new Date()){
  const prefs=prior.records.calendarAlerts?.value
  if(!prefs)return []
  const changes=[]
  for(const [id,kinds] of Object.entries(prefs)){
    if(!kinds.length)continue
    const local=id==='dayline'
    const rows=state=>local?Object.entries(state.records).filter(([key,r])=>key.startsWith('i:')&&r.value?.kind==='Event').map(([,r])=>r.value):
      state.records['c:'+id]?.value?.events.map(row=>({...row,kind:'Event'}))
    if(!local){
      const old=prior.records['c:'+id],current=next.records['c:'+id]
      if(old===current||!old?.value||!current?.value||old.value.publisher!==current.value.publisher)continue
    }
    const read=state=>helpers.calendarSnapshot(rows(state),id,now)
    const prev=read(prior)
    // Calendar feeds advance their one-year read window daily.
    if(!local){
      const last=prior.records['c:'+id].observed
      if(last)prev.until=helpers.calendarSnapshot([],id,new Date(last)).until
      else prev.until-=86400000
    }
    changes.push(...helpers.calendarChanges(prev,read(next),kinds))
  }
  return changes
}
let jwtCache
async function providerToken(){
  if(jwtCache&&Date.now()-jwtCache.at<45*60000)return jwtCache.jwt
  const {SecretsManagerClient,GetSecretValueCommand}=require('@aws-sdk/client-secrets-manager')
  const secret=await new SecretsManagerClient({}).send(new GetSecretValueCommand({SecretId:process.env.PUSH_KEY}))
  // Secrets Manager holds the unmodified APNs file. Only Lambda uses it to sign.
  const {APNS_KEY_ID:kid,APNS_TEAM_ID:team}=process.env
  if(!kid||!team||!secret.SecretBinary?.length)throw Error('Push signing unavailable')
  const key=require('node:crypto').createPrivateKey(Buffer.from(secret.SecretBinary))
  if(key.asymmetricKeyDetails?.namedCurve!=='prime256v1')throw Error('Unexpected APNs key type')
  const at=Date.now()
  const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url')
  const payload=encode({alg:'ES256',kid})+'.'+encode({iss:team,iat:Math.floor(at/1000)})
  const signature=require('node:crypto').sign('sha256',Buffer.from(payload),{key,dsaEncoding:'ieee-p1363'}).toString('base64url')
  jwtCache={at,jwt:payload+'.'+signature}
  return jwtCache.jwt
}
async function registerPush(owner,{token,enabled}){
  check(typeof token==='string'&&/^[a-f0-9]{64,200}$/.test(token)&&typeof enabled==='boolean')
  const TableName=process.env.PUSH_DEVICES
  const id={S:createHash('sha256').update(token).digest('hex')}
  if(!enabled){
    try{await db.send(new DeleteItemCommand({TableName,Key:{id},ConditionExpression:'#owner = :owner',
      ExpressionAttributeNames:{'#owner':'owner'},ExpressionAttributeValues:{':owner':{S:owner}}}))}
    catch(e){if(e.name!=='ConditionalCheckFailedException')throw e}
    return response(200,{active:false})
  }
  await providerToken()
  await db.send(new PutItemCommand({TableName,Item:{id,owner:{S:owner},token:{S:token},expiry:{N:String(Math.floor(Date.now()/1000)+2592000)}}}))
  return response(200,{active:true})
}
async function pushCalendar(owner,prior,next){
  const changes=pushChanges(prior,next,{calendarChanges,calendarSnapshot})
  if(!changes.length)return
  const TableName=process.env.PUSH_DEVICES
  let cursor
  const devices=[]
  do{
    const page=await db.send(new ScanCommand({TableName,ConsistentRead:true,ExclusiveStartKey:cursor,
      FilterExpression:'#owner = :o AND expiry > :now',ExpressionAttributeNames:{'#owner':'owner'},
      ExpressionAttributeValues:{':o':{S:owner},':now':{N:String(Math.floor(Date.now()/1000))}}}))
    devices.push(...page.Items)
    cursor=page.LastEvaluatedKey
  }while(cursor)
  if(!devices.length)return
  const jwt=await providerToken()
  const client=require('node:http2').connect('https://api.sandbox.push.apple.com')
  const timer=setTimeout(()=>client.destroy(),4500)
  client.on('error',()=>client.destroy())
  const message=JSON.stringify({aps:{alert:calendarMessage(changes,'',false),sound:'default','thread-id':'calendar'}})
  try{
    await Promise.all(devices.map(async device=>{
      const status=await new Promise(resolve=>{
        const req=client.request({':method':'POST',':path':'/3/device/'+device.token.S,authorization:'bearer '+jwt,
          'apns-topic':'local.dayline.personalhub','apns-push-type':'alert','apns-priority':'10','apns-expiration':'0'})
        req.on('response',h=>resolve(h[':status']))
        req.on('error',()=>resolve(0))
        req.on('close',()=>resolve(0))
        req.resume()
        req.end(message)
      })
      if(status===410)await registerPush(owner,{token:device.token.S,enabled:false})
      if(status!==200)console.warn('Calendar push status',status)
    }))
  }finally{clearTimeout(timer);client.destroy()}
}
module.exports={pushChanges}
