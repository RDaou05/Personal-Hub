import {readFileSync} from 'node:fs'
const settings=JSON.parse(readFileSync(new URL('./public.json',import.meta.url)))
const code=['merge.cjs','verify.cjs','../public/calendar-alerts.mjs','push.cjs','dismiss.cjs','service.cjs'].map(n=>readFileSync(new URL(n,import.meta.url),'utf8')).join('\n').replace(/^module.exports=.*$/gm,'').replace(/^export function /gm,'function ')
const R={},ref=Ref=>({Ref}),attr=(id,name='Arn')=>({'Fn::GetAtt':[id,name]}),sub=s=>({'Fn::Sub':s})
function add(name,type,Properties,extra={}){R[name]={Type:'AWS::'+type,Properties,...extra};return ref(name)}
const data=add('Data','S3::Bucket',{
  PublicAccessBlockConfiguration:{BlockPublicAcls:true,BlockPublicPolicy:true,IgnorePublicAcls:true,RestrictPublicBuckets:true},
  OwnershipControls:{Rules:[{ObjectOwnership:'BucketOwnerEnforced'}]},
  BucketEncryption:{ServerSideEncryptionConfiguration:[{ServerSideEncryptionByDefault:{SSEAlgorithm:'AES256'}}]},
  VersioningConfiguration:{Status:'Enabled'},
  LifecycleConfiguration:{Rules:[{Status:'Enabled',NoncurrentVersionExpiration:{NoncurrentDays:7}}]}
},{DeletionPolicy:'Retain',UpdateReplacePolicy:'Retain'})
// n8n applies the HTTPS-only bucket policy automatically. Preserve account-managed policies.
if(process.env.DAYLINE_MANAGE_TLS==='1')add('SecureTransport','S3::BucketPolicy',{Bucket:data,PolicyDocument:{Version:'2012-10-17',Statement:[
  {Effect:'Deny',Principal:'*',Action:'s3:*',Resource:[attr('Data'),sub('${Data.Arn}/*')],Condition:{Bool:{'aws:SecureTransport':'false'}}}
]}})
const secret=add('Pairing','SecretsManager::Secret',{GenerateSecretString:{PasswordLength:48,ExcludePunctuation:true,IncludeSpace:false}})
const connections=add('Connections','DynamoDB::Table',{BillingMode:'PAY_PER_REQUEST',AttributeDefinitions:[{AttributeName:'id',AttributeType:'S'}],
  KeySchema:[{AttributeName:'id',KeyType:'HASH'}],TimeToLiveSpecification:{AttributeName:'expiry',Enabled:true},SSESpecification:{SSEEnabled:true}})
const pushDevices=add('PushDevices','DynamoDB::Table',{BillingMode:'PAY_PER_REQUEST',AttributeDefinitions:[{AttributeName:'id',AttributeType:'S'}],
  KeySchema:[{AttributeName:'id',KeyType:'HASH'}],TimeToLiveSpecification:{AttributeName:'expiry',Enabled:true},SSESpecification:{SSEEnabled:true}})
const pushKey=add('PushKey','SecretsManager::Secret',{Name:'dayline/calendar/apns',Description:'Dayline sandbox APNs signing key'},{DeletionPolicy:'Retain'})
const api=add('Http','ApiGatewayV2::Api',{Name:'Dayline sync',ProtocolType:'HTTP',CorsConfiguration:{
  AllowOrigins:['http://127.0.0.1:4173'],AllowMethods:['POST'],AllowHeaders:['authorization','content-type'],MaxAge:3600}})
const socket=add('Socket','ApiGatewayV2::Api',{Name:'Dayline changes',ProtocolType:'WEBSOCKET',RouteSelectionExpression:'$request.body.action'})
const allow=(Action,Resource)=>({Effect:'Allow',Action,Resource})
const log=add('Logs','Logs::LogGroup',{RetentionInDays:7})
add('Role','IAM::Role',{AssumeRolePolicyDocument:{Version:'2012-10-17',Statement:[{Effect:'Allow',Principal:{Service:'lambda.amazonaws.com'},Action:'sts:AssumeRole'}]},
  Policies:[{PolicyName:'DaylineOnly',PolicyDocument:{Version:'2012-10-17',Statement:[
    allow(['s3:GetObject','s3:PutObject'],sub('${Data.Arn}/accounts/*')),allow('s3:ListBucket',attr('Data')),
    allow(['dynamodb:Scan','dynamodb:GetItem','dynamodb:PutItem','dynamodb:DeleteItem'],attr('Connections')),
    allow(['dynamodb:Scan','dynamodb:PutItem','dynamodb:DeleteItem'],attr('PushDevices')),
    allow('secretsmanager:GetSecretValue',pushKey),
    allow('execute-api:ManageConnections',sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Socket}/live/POST/@connections/*')),
    allow(['logs:CreateLogStream','logs:PutLogEvents'],attr('Logs'))
  ]}}]})
const fn=add('Sync','Lambda::Function',{Runtime:'nodejs22.x',Handler:'index.handler',Role:attr('Role'),MemorySize:256,Timeout:20,
  Code:{ZipFile:code},LoggingConfig:{LogGroup:log},
  Environment:{Variables:{PUSH_DEVICES:pushDevices,PUSH_KEY:pushKey,APNS_KEY_ID:'9TH86NVJDF',APNS_TEAM_ID:'PBX377XPCS',
    BUCKET:data,POOL:settings.pool,CLIENT:settings.client,CONNECTIONS:connections,ENDPOINT:sub('https://${Socket}.execute-api.${AWS::Region}.amazonaws.com/live')}}})
for(const [id,ApiId,paths] of [['Http',api,['POST /sync']],['Socket',socket,['$connect','$disconnect','$default']]]){
  const http=id==='Http'
  add(id+'Invoke','Lambda::Permission',{Action:'lambda:InvokeFunction',FunctionName:fn,Principal:'apigateway.amazonaws.com',
    SourceArn:sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${'+id+'}/*')})
  const integration=add(id+'Integration','ApiGatewayV2::Integration',{ApiId,IntegrationType:'AWS_PROXY',IntegrationMethod:'POST',
    IntegrationUri:sub('arn:${AWS::Partition}:apigateway:${AWS::Region}:lambda:path/2015-03-31/functions/${Sync.Arn}/invocations'),
    ...(http?{PayloadFormatVersion:'2.0'}:{})})
  const routes=paths.map((RouteKey,i)=>{
    const name=id+'Route'+i
    add(name,'ApiGatewayV2::Route',{ApiId,RouteKey,AuthorizationType:'NONE',Target:{'Fn::Join':['/',['integrations',integration]]}})
    return name
  })
  add(id+'Stage','ApiGatewayV2::Stage',{ApiId,StageName:'live',AutoDeploy:true,DefaultRouteSettings:{ThrottlingRateLimit:6,ThrottlingBurstLimit:16}},{DependsOn:routes})
}
const stack={AWSTemplateFormatVersion:'2010-09-09',Resources:R,Outputs:{Api:{Value:api},Stream:{Value:socket},Accounts:{Value:settings.pool}}}
console.log(JSON.stringify(stack))
