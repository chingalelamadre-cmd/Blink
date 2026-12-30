// Optional managed email/password authentication. Keys stay on the server.
export const firebaseEnabled = process.env.NODE_ENV === 'production' && !!process.env.FIREBASE_API_KEY
const errors = {
 EMAIL_EXISTS: [409, 'That username or email is in use.'],
 INVALID_LOGIN_CREDENTIALS: [401, 'Incorrect sign-in details.'],
 INVALID_PASSWORD: [401, 'Incorrect sign-in details.'],
 EMAIL_NOT_FOUND: [401, 'Incorrect sign-in details.'],
 USER_DISABLED: [403, 'Account unavailable.'],
 INVALID_OOB_CODE: [400, 'The link expired or was already used. Request a new one.'],
 EXPIRED_OOB_CODE: [400, 'The link expired or was already used. Request a new one.'],
 TOO_MANY_ATTEMPTS_TRY_LATER: [429, 'Try again later.']
}
export async function firebaseRequest(operation, payload) {
 const url = new URL('https://identitytoolkit.googleapis.com/v1/accounts:' + operation)
 url.searchParams.set('key', process.env.FIREBASE_API_KEY || '')
 let response, body
 try {
  response = await fetch(url, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(payload), signal:AbortSignal.timeout(10000)})
  body = await response.json()
 } catch {
  throw Object.assign(Error('Account service unavailable. Try again shortly.'),{status:503})
 }
 if (!response.ok) {
  const code = String(body?.error?.message || '').split(' : ')[0]
  const [status,message] = errors[code] || [503, 'Account service unavailable. Try again shortly.']
  throw Object.assign(Error(message),{status})
 }
 return body
}
export async function firebaseSignIn(email,password) {
 if(typeof password !== 'string' || password.length < 12 || password.length > 128) throw Object.assign(Error('Incorrect sign-in details.'),{status:401})
 return firebaseRequest('signInWithPassword',{email,password,returnSecureToken:true})
}
export function firebaseVerifyMail(idToken) {
 return firebaseRequest('sendOobCode',{requestType:'VERIFY_EMAIL',idToken})
}
export async function firebaseProfile(idToken) {
 const result = await firebaseRequest('lookup',{idToken})
 const account = result.users?.[0]
 if(!account) throw Object.assign(Error('Account unavailable.'),{status:403})
 return account
}
