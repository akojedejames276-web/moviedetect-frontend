import { initializeApp } from 'firebase/app';
import { initializeAnalytics,isSupported,logEvent } from 'firebase/analytics';
import {
  initializeAuth,connectAuthEmulator,inMemoryPersistence,browserPopupRedirectResolver,GoogleAuthProvider,RecaptchaVerifier,
  createUserWithEmailAndPassword,sendEmailVerification,sendPasswordResetEmail,signInWithEmailAndPassword,
  signInWithPhoneNumber,signInWithPopup,signOut,updateProfile
} from 'firebase/auth';

let app;
let auth;
let analytics;
const catalogPaths=new Set(['/','/detect','/watch','/movies','/tv-shows','/genres','/live','/sports','/pricing']);
export async function recordFirebasePage(config,path){
  if(config.emulatorUrl||!config.measurementId||!catalogPaths.has(path))return;
  analytics??=isSupported().then(supported=>supported&&initializeAnalytics(app??=initializeApp(config),{
    config:{send_page_view:false,page_location:location.origin+path}
  })).catch(()=>null);
  const instance=await analytics;
  if(instance)logEvent(instance,'page_view',{page_location:location.origin+path});
}
export function mountFirebaseAuth(container,config,onSignedIn){
  if(!auth){
    const {emulatorUrl,...sdkConfig}=config;
    auth=initializeAuth(app??=initializeApp(sdkConfig),{
      persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver
    });
    if(emulatorUrl&&['localhost','127.0.0.1'].includes(location.hostname))connectAuthEmulator(auth,emulatorUrl);
  }
  auth.useDeviceLanguage();
  container.innerHTML=`
    <h2>Sign in with Firebase</h2>
    <button class="button outline" type="button" data-google>Continue with Google</button>
    <form class="stack-form" data-email>
      <label>Email <input type="email" name="email" autocomplete="email" required></label>
      <label>Password <input type="password" name="password" autocomplete="current-password" required></label>
      <button class="button" type="submit" value="signin">Sign in with email</button>
      <button class="button outline" type="submit" value="signup">Create Firebase account</button>
      <button class="plain inline-link" type="submit" value="reset" formnovalidate>Reset Firebase password</button>
    </form>
    <form class="stack-form" data-phone>
      <label>Phone number <input type="tel" name="phone" autocomplete="tel" placeholder="+234…" required></label>
      <p>We’ll send a verification code by SMS. Standard rates may apply.</p>
      <button class="button outline" type="submit">Send SMS code</button>
    </form>
    <form class="stack-form" data-code hidden>
      <label>SMS code <input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required></label>
      <button class="button" type="submit">Verify code</button>
    </form>
    <div data-captcha></div>
    <p class="form-status" role="status"></p>`;
  const status=container.querySelector('[role=status]');
  const codeForm=container.querySelector('[data-code]');
  let confirmation;
  let captcha;
  let busy=false;
  function run(work){
    if(busy)return;
    busy=true;
    container.setAttribute('aria-busy','true');
    status.textContent='';
    void Promise.resolve().then(work).catch(error=>{
      const messages={
        'auth/popup-closed-by-user':'Google sign-in was closed. Try again when you’re ready.',
        'auth/popup-blocked':'Allow pop-ups from MovieDetect and try again.',
        'auth/invalid-credential':'Check your email and password and try again.',
        'auth/email-already-in-use':'This email already has a Firebase account. Sign in or reset your password.',
        'auth/invalid-verification-code':'Check the SMS code and try again.',
        'auth/too-many-requests':'Too many attempts. Try again later.'
      };
      status.textContent=messages[error.code]||(error.code?'Firebase sign-in is unavailable right now.':error.message);
    }).finally(()=>{busy=false;container.removeAttribute('aria-busy');});
  }
  async function finish(user){
    try{
      const response=await fetch('/api/auth/firebase/session',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:await user.getIdToken()})
      });
      if(!response.ok)throw new Error((await response.json()).error||'Could not open your MovieDetect session.');
      onSignedIn();
    }finally{await signOut(auth);}
  }
  container.querySelector('[data-google]').addEventListener('click',()=>run(async()=>{
    const provider=new GoogleAuthProvider();
    provider.setCustomParameters({prompt:'select_account'});
    const {user}=await signInWithPopup(auth,provider);
    await finish(user);
  }));
  container.querySelector('[data-email]').addEventListener('submit',event=>{
    event.preventDefault();
    const {email,password}=Object.fromEntries(new FormData(event.currentTarget));
    const action=event.submitter?.value;
    run(async()=>{
      if(action==='reset'){
        if(!event.target.elements.email.validity.valid)throw new Error('Enter your Firebase account email.');
        try{await sendPasswordResetEmail(auth,email.trim());}
        catch(error){if(error.code!=='auth/user-not-found')throw error;}
        status.textContent='If an account exists, check your inbox for a password reset link.';
        return;
      }
      if(action==='signup'&&password.length<8)throw new Error('Use at least eight characters for your password.');
      const credential=await (action==='signup'?createUserWithEmailAndPassword:signInWithEmailAndPassword)(auth,email.trim(),password);
      if(!credential.user.emailVerified){
        try{
          if(action==='signup')await updateProfile(credential.user,{displayName:email.split('@')[0].slice(0,100)});
          await sendEmailVerification(credential.user);
          status.textContent='Check your inbox to verify your email, then sign in again.';
        }finally{await signOut(auth);}
        return;
      }
      await finish(credential.user);
    });
  });
  container.querySelector('[data-phone]').addEventListener('submit',event=>{
    event.preventDefault();
    const phone=new FormData(event.currentTarget).get('phone').trim();
    run(async()=>{
      if(!/^\+[1-9]\d{7,14}$/.test(phone))throw new Error('Include the country code, such as +234.');
      captcha?.clear();
      captcha=new RecaptchaVerifier(auth,container.querySelector('[data-captcha]'),{size:'invisible'});
      try{confirmation=await signInWithPhoneNumber(auth,phone,captcha);}
      finally{captcha.clear();captcha=null;}
      codeForm.hidden=false;
      codeForm.elements.code.focus();
      status.textContent='Enter the verification code sent to your phone.';
    });
  });
  codeForm.addEventListener('submit',event=>{
    event.preventDefault();
    const code=new FormData(event.currentTarget).get('code').trim();
    run(async()=>{if(confirmation)await finish((await confirmation.confirm(code)).user);});
  });
}
