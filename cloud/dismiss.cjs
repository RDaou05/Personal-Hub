// Exact-occurrence grants allow a locked phone to stop one alarm without
// access to Cognito, the workspace, the APNs key or a general-purpose token.
function dismissalGrants(owner,bindings,now=Math.floor(Date.now()/1000)){
  const pairs=Object.entries(bindings)
  if(!pairs.length||pairs.length>30)throw new RangeError()
  return pairs.map(([key,digest])=>{
    const at=Number(key.split('.').at(-1))
    if(!/^[ir]\.[a-zA-Z0-9_.-]{1,525}\.\d{10}$/.test(key)||at<now-172800||at>now+400*86400||
       typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest))throw new RangeError()
    return {id:{S:'dismiss:'+digest},account:{S:owner},occurrence:{S:key},expiry:{N:String(at+172800)}}
  })
}
function dismissalRequest(item,now=Date.now()){
  if(!item||Number(item.expiry.N)*1000<=now)return null
  const key=item.occurrence.S
  if(Number(key.split('.').at(-1))*1000>now+90000)return null
  return {owner:item.account.S,input:{revision:0,schema:5,changes:{['s:'+key]:String(now)}}}
}
async function redeemDismissal(token){
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return response(403)
  const digest=createHash('sha256').update(token).digest('hex')
  const {Item}=await db.send(new GetItemCommand({TableName,Key:{id:{S:'dismiss:'+digest}},ConsistentRead:true}))
  const request=dismissalRequest(Item)
  if(!request)return response(403)
  return exchange(request.input,request.owner,true)
}
module.exports={dismissalGrants,dismissalRequest}
