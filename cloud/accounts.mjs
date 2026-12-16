// Only provider secret references enter the template. No values or client secrets in the apps.
const pool={Ref:'Accounts'},domain='dayline-hub-6c4146e7'
const Resources={
  Accounts:{Type:'AWS::Cognito::UserPool',DeletionPolicy:'Retain',UpdateReplacePolicy:'Retain',Properties:{
    UserPoolName:'Dayline accounts',UserPoolTier:'ESSENTIALS',UsernameAttributes:['email'],
    UsernameConfiguration:{CaseSensitive:false},AutoVerifiedAttributes:['email'],
    Policies:{PasswordPolicy:{MinimumLength:12,RequireLowercase:true,RequireUppercase:true,RequireNumbers:true,RequireSymbols:true,TemporaryPasswordValidityDays:2},
      SignInPolicy:{AllowedFirstAuthFactors:['PASSWORD','WEB_AUTHN']}},
    UserAttributeUpdateSettings:{AttributesRequireVerificationBeforeUpdate:['email']},
    AccountRecoverySetting:{RecoveryMechanisms:[{Name:'verified_email',Priority:1}]},
    MfaConfiguration:'OPTIONAL',EnabledMfas:['SOFTWARE_TOKEN_MFA'],
    WebAuthnRelyingPartyID:domain+'.auth.us-east-1.amazoncognito.com',WebAuthnUserVerification:'required',
    WebAuthnFactorConfiguration:'MULTI_FACTOR_WITH_USER_VERIFICATION',
    VerificationMessageTemplate:{DefaultEmailOption:'CONFIRM_WITH_CODE',EmailSubject:'Your Dayline verification code',EmailMessage:'Enter {####} to verify your Dayline account. If you did not request this code, ignore this email.'}
  }},
  Domain:{Type:'AWS::Cognito::UserPoolDomain',Properties:{Domain:domain,UserPoolId:pool,ManagedLoginVersion:2}}
}
const providers=['COGNITO']
for(const [provider,secret,keys] of [
  ['Google','dayline/oauth/google',['client_id','client_secret']],
  ['SignInWithApple','dayline/oauth/apple',['client_id','team_id','key_id','private_key']]
]){
  const enabled=(process.env.DAYLINE_PROVIDERS??'Google,SignInWithApple').split(',').includes(provider)
  if(!enabled)continue
  const details=Object.fromEntries(keys.map(k=>[k,'{{resolve:secretsmanager:'+secret+':SecretString:'+k+'}}']))
  details.authorize_scopes=provider==='Google'?'openid email profile':'email name'
  Resources[provider]={Type:'AWS::Cognito::UserPoolIdentityProvider',Properties:{UserPoolId:pool,ProviderName:provider,ProviderType:provider,ProviderDetails:details,AttributeMapping:{email:'email'}}}
  providers.push(provider)
}
const callbacks=['http://127.0.0.1:4173/auth/callback','daylinehub://auth/callback']
Resources.Client={Type:'AWS::Cognito::UserPoolClient',DependsOn:['Domain',...providers.slice(1)],Properties:{
  UserPoolId:pool,ClientName:'Dayline',GenerateSecret:false,PreventUserExistenceErrors:'ENABLED',
  AllowedOAuthFlowsUserPoolClient:true,AllowedOAuthFlows:['code'],AllowedOAuthScopes:['openid','email','aws.cognito.signin.user.admin'],
  SupportedIdentityProviders:providers,CallbackURLs:callbacks,LogoutURLs:['http://127.0.0.1:4173/','daylinehub://auth/logout'],
  ExplicitAuthFlows:['ALLOW_USER_AUTH','ALLOW_REFRESH_TOKEN_AUTH'],
  ReadAttributes:['email','email_verified'],WriteAttributes:['email'],
  AccessTokenValidity:15,IdTokenValidity:15,RefreshTokenValidity:30,EnableTokenRevocation:true,
  TokenValidityUnits:{AccessToken:'minutes',IdToken:'minutes',RefreshToken:'days'}
}}
Resources.Login={Type:'AWS::Cognito::ManagedLoginBranding',Properties:{UserPoolId:pool,ClientId:{Ref:'Client'},UseCognitoProvidedValues:true}}
console.log(JSON.stringify({Resources,Outputs:{Pool:{Value:pool},Client:{Value:{Ref:'Client'}},Domain:{Value:domain+'.auth.us-east-1.amazoncognito.com'},Providers:{Value:providers.join(',')}}}))
