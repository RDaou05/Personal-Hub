const {S3Client,GetObjectCommand,PutObjectCommand}=require('@aws-sdk/client-s3')
const {DynamoDBClient,PutItemCommand,DeleteItemCommand,ScanCommand}=require('@aws-sdk/client-dynamodb')
const {ApiGatewayManagementApiClient,PostToConnectionCommand}=require('@aws-sdk/client-apigatewaymanagementapi')
const s3=new S3Client({}),db=new DynamoDBClient({})
const ws=new ApiGatewayManagementApiClient({endpoint:process.env.ENDPOINT,maxAttempts:1})

const TableName=process.env.CONNECTIONS
const response=(statusCode,data={})=>({statusCode,body:JSON.stringify(data),headers:{'cache-control':'no-store','content-type':'application/json'}})
const authenticate=token=>principal(token,process.env.POOL,process.env.CLIENT)
const remove=id=>db.send(new DeleteItemCommand({TableName,Key:{id:{S:id}}}))
async function send(id,payload){
  try{await ws.send(new PostToConnectionCommand({ConnectionId:id,Data:Buffer.from(JSON.stringify(payload))}))}
  catch(e){if(e.$metadata?.httpStatusCode===410)await remove(id);else throw e}
}
async function notify(revision,owner){
  let cursor
  do {
    const {Items,LastEvaluatedKey}=await db.send(new ScanCommand({TableName,ConsistentRead:true,ExclusiveStartKey:cursor,
      FilterExpression:'#owner = :owner AND #expiry > :now',ExpressionAttributeNames:{'#owner':'owner','#expiry':'expiry'},
      ExpressionAttributeValues:{':owner':{S:owner},':now':{N:String(Math.floor(Date.now()/1000))}}}))
    await Promise.allSettled(Items.map(i=>send(i.id.S,{revision})))
    cursor=LastEvaluatedKey
  }while(cursor)
}
async function exchange(input,owner){
  const file={Bucket:process.env.BUCKET,Key:'accounts/'+owner+'.json'}
  for(let attempt=0;attempt<5;attempt++){
    let current={revision:0,records:{}},match={IfNoneMatch:'*'}
    try{
      const object=await s3.send(new GetObjectCommand(file))
      current=JSON.parse(await object.Body.transformToString())
      match={IfMatch:object.ETag}
    }catch(e){if(e.name!=='NoSuchKey')throw e}
    if(input.revision>current.revision)return response(409)
    const next=merge(current,input)
    const reply=snapshot(next,input.revision,input.full===true,input.schema)
    if(reply.values&&![2,3,4,5].includes(input.schema)){
      delete reply.values.shortcut
      delete reply.values.taskOrder
      delete reply.values.noteMode
    }
    const result=response(200,reply)
    if(Buffer.byteLength(result.body)>4000000)return response(413)
    if(next!==current){
      try{
        await s3.send(new PutObjectCommand({...file,...match,Body:JSON.stringify(next),ContentType:'application/json',ServerSideEncryption:'AES256'}))
      }catch(e){if([409,412].includes(e.$metadata?.httpStatusCode))continue;throw e}
      await notify(next.revision,owner).catch(()=>{})
    }
    return result
  }
  return response(503)
}
exports.handler=async event=>{
  try{
    const ctx=event.requestContext
    if(ctx.connectionId){
      if(ctx.eventType==='CONNECT')return {statusCode:200}
      if(ctx.eventType==='DISCONNECT'){await remove(ctx.connectionId);return {statusCode:200}}
      const user=await authenticate(JSON.parse(event.body).token)
      if(!user)return {statusCode:403}
      await db.send(new PutItemCommand({TableName,Item:{id:{S:ctx.connectionId},owner:{S:user.id},expiry:{N:String(user.expiry)}}}))
      await send(ctx.connectionId,{ready:true})
      return {statusCode:200}
    }
    const header=event.headers?.authorization||''
    const user=header.startsWith('Bearer ')?await authenticate(header.slice(7)):null
    if(!user)return response(403)
    if(event.body?.length>4000000)return response(413)
    return await exchange(JSON.parse(event.body),user.id)
  }catch(e){
    return response(e instanceof RangeError||e instanceof SyntaxError||e instanceof TypeError?400:500)
  }
}
