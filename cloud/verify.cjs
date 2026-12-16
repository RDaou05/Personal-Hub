// A token is untrusted until Cognito GetUser authenticates it, including revocation.
async function principal(token,pool,client,request=fetch){
  if(typeof token!=='string'||token.length>16384||token.split('.').length!==3)return null
  let claims
  try{claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url'))}catch{return null}
  if(!claims||claims.iss!=='https://cognito-idp.us-east-1.amazonaws.com/'+pool||
     claims.client_id!==client||claims.token_use!=='access'||!Number.isSafeInteger(claims.exp)||
     claims.exp<=Date.now()/1000||!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(claims.sub))return null
  const result=await request('https://cognito-idp.us-east-1.amazonaws.com/',{method:'POST',redirect:'error',
    headers:{'content-type':'application/x-amz-json-1.1','x-amz-target':'AWSCognitoIdentityProviderService.GetUser'},
    body:JSON.stringify({AccessToken:token}),signal:AbortSignal.timeout(7000)})
  if(!result.ok){
    if(result.status>=500||result.status===429)throw Error('Identity service unavailable')
    return null
  }
  const profile=await result.json()
  const attributes=Object.fromEntries(profile.UserAttributes.map(({Name,Value})=>[Name,Value]))
  if(attributes.sub!==claims.sub)return null
  return {id:claims.sub,email:attributes.email,expiry:claims.exp,mfa:profile.UserMFASettingList?.includes('SOFTWARE_TOKEN_MFA')??false}
}
module.exports={principal}
