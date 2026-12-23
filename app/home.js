'use client';
import {useEffect,useState,useCallback,useRef} from 'react';
import {ArrowRight,Users,ShieldCheck,Download,LockKeyhole,CheckCircle2,Share2,LoaderCircle,MessageCircle,FileText,ArrowUpRight,Clock,LogOut,UserRound,Smartphone} from 'lucide-react';
import {Header,usePreferences,api,errorText} from './ui';
import {GroupAvatar,VerifiedGroupMark} from './group-photo';
function campaignQuery(){const match=location.pathname.match(/^\/c\/([^/]+)\/?$/);if(match)return '?code='+encodeURIComponent(match[1]);const id=new URLSearchParams(location.search).get('campaign');return id===null?'':'?campaign='+encodeURIComponent(id)}
export default function Home(){
 const pref=usePreferences(),{sw,lang}=pref,t=(a,b)=>sw?b:a;
 const [campaign,setCampaign]=useState(null),[loaded,setLoaded]=useState(false),[serviceError,setServiceError]=useState(''),[mode,setMode]=useState('join'),[name,setName]=useState(''),[phone,setPhone]=useState(''),[consent,setConsent]=useState(false),[notify,setNotify]=useState(true),[challenge,setChallenge]=useState(''),[otp,setOtp]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[cooldown,setCooldown]=useState(0),[toast,setToast]=useState(''),[verifiedPopup,setVerifiedPopup]=useState(null);
 const successDialog=useRef(null),registrationPanel=useRef(null),phoneInput=useRef(null),otpInput=useRef(null);
 const refresh=useCallback(async()=>{const requested=campaignQuery();const stillCurrent=()=>campaignQuery()===requested;try{const r=await api('campaigns'+requested);if(!stillCurrent())return;const selected=r.campaigns[0]||null;setCampaign(selected);setServiceError('');return selected}catch(e){if(stillCurrent()){setServiceError(e.message);if(e.message==='CAMPAIGN_NOT_FOUND')setCampaign(null)}}finally{if(stillCurrent())setLoaded(true)}},[]);
 useEffect(()=>{refresh();const timer=setInterval(refresh,10000);return()=>clearInterval(timer)},[refresh]);
 useEffect(()=>{setChallenge('');setOtp('');setError('');setMode('join')},[campaign?.id]);
 useEffect(()=>{if(verifiedPopup&&successDialog.current&&!successDialog.current.open)successDialog.current.showModal()},[verifiedPopup]);
 useEffect(()=>{if(cooldown<=0)return;const timer=setTimeout(()=>setCooldown(c=>c-1),1000);return()=>clearTimeout(timer)},[cooldown]);
 useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(''),3000);return()=>clearTimeout(timer)},[toast]);
 const c=campaign,complete=c?.status==='completed',pct=c?Math.min(100,Math.round(c.count/c.target*100)):0,access=mode==='access'||complete;
 const showForm=!!c&&!c.isMember&&!serviceError;
 function goToRegistration(){
  setMode('access');
  registrationPanel.current?.scrollIntoView({behavior:'smooth',block:'start'});
  (challenge?otpInput:phoneInput).current?.focus({preventScroll:true});
 }
 async function request(e){e?.preventDefault();if(!c)return;const link=new URL(c.link||'/?campaign='+c.id,location.origin);if(location.pathname+location.search!==link.pathname+link.search)history.replaceState(null,'',link.pathname+link.search);setBusy(true);setError('');try{const r=await api('otp/request',{campaignId:c.id,name,phone,consent,notify,mode:access?'access':'join',lang});setChallenge(r.challenge);setOtp('');setCooldown(60)}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function verify(e){e.preventDefault();setBusy(true);setError('');try{await api('otp/verify',{challenge,otp});setChallenge('');setOtp('');const fresh=await refresh();const verifiedGroup=fresh?.id===c?.id?fresh:c;setVerifiedPopup({profilePhotoUrl:verifiedGroup?.profilePhotoUrl??null,name:verifiedGroup?.name??''})}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function share(){
  if(!c)return;
  const url=c.link||location.origin+'/?campaign='+c.id;
  if(navigator.share){try{await navigator.share({title:c.name||'University Connection',url});return}catch(e){if(e.name==='AbortError')return}}
  try{await navigator.clipboard.writeText(url);setToast(t('Group link copied','Link ya group imenakiliwa'))}
  catch{setToast(t('Could not copy the link. Copy it from your browser.','Link haija-copy. Copy kutoka kwenye browser.'))}
 }
 async function withdraw(){if(!confirm(t('Remove your contact? Previously downloaded files cannot be recalled.','Unataka kujiondoa? VCF zilizodownloadiwa tayari haziwezi kurudishwa.')))return;try{await api('withdraw',{campaignId:c.id});await refresh()}catch(e){setError(e.message)}}
 return (
  <div className="shell public-shell">
   <Header pref={pref}/>
   <main className="public-main">
    <section className="public-intro">
     <h1>{t('Sign up and connect','Jisajili ujuane')}<br/><span>{t('with new friends','na marafiki mbalimbali')}</span></h1>
     <p>{t('Meet new people and grow your WhatsApp contacts through verified groups.','Kutana na marafiki wapya na ongeza contacts zako za WhatsApp.')}</p>
    </section>

    <div className={'public-workspace'+(showForm?'':' public-single')}>
     <section className="public-overview" aria-label={t('Group details','Taarifa za group')}>
      {serviceError?(
       <div className="panel public-empty">
        <span className="public-empty-icon"><MessageCircle size={28}/></span>
        <h2>{serviceError==='CAMPAIGN_NOT_FOUND'?t('Group unavailable','Group haipatikani'):t('Service unavailable','Huduma ina tatizo')}</h2>
        <p>{serviceError==='CAMPAIGN_NOT_FOUND'?t('This group link is expired or no longer available.','Link hii ya group imeisha muda au group haipo tena.'):errorText(serviceError,sw)}</p>
        {serviceError==='CAMPAIGN_NOT_FOUND'?<a className="secondary" href="/">{t('View current group','Angalia group inayoendelea')}<ArrowRight size={16}/></a>:<button className="secondary" onClick={refresh}>{t('Try again','Jaribu tena')}</button>}
       </div>
      ):!loaded?(
       <div className="panel public-empty" role="status"><LoaderCircle className="spin" size={30}/><p>{t('Loading group…','Inapakia group…')}</p></div>
      ):!c?(
       <div className="panel public-empty"><span className="public-empty-icon"><Users size={30}/></span><h2>{t('No group open yet','Bado hakuna group')}</h2><p>{t('A new group will appear here when the admin publishes it.','Group mpya itaonekana hapa admin atakapoiweka.')}</p></div>
      ):(
       <>
        <article className="panel public-group-card">
         <div className="public-group-header">
          <div className="public-group-identity">
           <GroupAvatar src={c.profilePhotoUrl} large/>
           <div className="public-group-name">
            <h2>{c.name}</h2>
            <span className={'status public-group-status'+(complete?' done':'')}><i/>{complete?t('Target reached','Target imefikiwa'):t('Registration open','Usajili upo wazi')}</span>
           </div>
          </div>
          <button type="button" className="secondary public-share" onClick={share} aria-label={t('Share group link','Share link ya group')}><Share2 size={17}/><span>{t('Share link','Share link')}</span></button>
         </div>

         <div className="public-progress">
          <div className="public-progress-top">
           <div>
            <span className="public-stat-label">{t('Verified participants','Watu waliohakikiwa')}</span>
            <div className="public-stat"><strong>{c.count.toLocaleString()}</strong><span>/ {c.target.toLocaleString()}</span></div>
           </div>
           <div className="public-percent"><strong>{pct}%</strong><span>{t('of target','ya target')}</span></div>
          </div>
          <div className="progress-track public-progress-track" role="progressbar" aria-label={t('Group progress','Maendeleo ya group')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><div style={{width:pct+'%'}}/></div>
          <div className="public-progress-bottom">
           <span>{complete?<><CheckCircle2 size={16}/>{t('Target achieved','Target imefikiwa')}</>:<><Users size={16}/>{t(Math.max(0,c.target-c.count).toLocaleString()+' participants remaining','Bado watu '+Math.max(0,c.target-c.count).toLocaleString())}</>}</span>
          </div>
         </div>
        </article>

        <section className={'panel public-vcf-card'+(complete&&c.isMember?' public-vcf-ready':'')} aria-labelledby="public-vcf-title">
         <div className="public-vcf-icon"><FileText size={25}/></div>
         <div className="public-vcf-info">
          <h3 id="public-vcf-title">{t('Group VCF file','VCF ya group')}</h3>
          <p>{complete?c.isMember?t('Download all verified group contacts.','Download contacts zote zilizohakikiwa.'):t('Verify your WhatsApp number to download.','Hakiki namba yako ya WhatsApp ili kudownload.'):t('Unlocks when the target is reached.','Target ikifikiwa utaweza kudownload.')}</p>
          {complete&&c.expiresAt&&<small><Clock size={13}/>{t('Available until','Inapatikana hadi')} {new Date(c.expiresAt).toLocaleDateString(sw?'sw-TZ':'en-GB')}</small>}
         </div>
         {complete&&c.isMember?(
          <a className="primary public-download" href={'/api/download?campaign='+c.id}><Download size={18}/>{t('Download','Download')}</a>
         ):complete?(
          <button type="button" className="secondary public-download" onClick={goToRegistration}><ShieldCheck size={17}/>{t('Verify to download','Hakiki namba')}</button>
         ):(
          <button type="button" className="secondary public-download" disabled><LockKeyhole size={15}/>{t('Locked','Imefungwa')}</button>
         )}
        </section>
        {c.isMember&&error&&<p role="alert" className="error">{errorText(error,sw)}</p>}
       </>
      )}
     </section>

     {showForm&&(
      <section ref={registrationPanel} className="panel form-panel public-registration" aria-labelledby="registration-title">
       {challenge?(
        <form onSubmit={verify} aria-busy={busy}>
         <div className="public-form-heading"><span className="public-form-icon"><MessageCircle size={22}/></span><div><h2 id="registration-title">{t('Verify your WhatsApp','Hakiki WhatsApp yako')}</h2><p>{t('Enter the 6-digit code sent to ','Weka code ya namba 6 uliyotumiwa kwenye ')}<strong className="public-phone-display">{phone}</strong>.</p></div></div>
         <label htmlFor="otp">{t('Verification code','Code ya verification')}</label>
         <input ref={otpInput} id="otp" className="otp public-otp" autoComplete="one-time-code" inputMode="numeric" maxLength={6} placeholder="000000" value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,''))} required/>
         {error&&<p role="alert" className="error">{errorText(error,sw)}</p>}
         <button type="submit" className="primary full public-submit" disabled={busy||otp.length!==6}>{busy?<LoaderCircle size={20} className="spin"/>:<ShieldCheck size={19}/>} {t('Verify number','Hakiki namba')}<ArrowRight size={19}/></button>
         <div className="public-help-row"><button type="button" className="text-button" disabled={busy} onClick={()=>{setChallenge('');setOtp('');setError('')}}>{t('Change number','Badilisha namba')}</button><button type="button" disabled={cooldown>0||busy} className="text-button" onClick={request}>{cooldown>0?t('Resend in '+cooldown+'s','Tuma tena baada ya '+cooldown+'s'):t('Resend code','Tuma code tena')}</button></div>
        </form>
       ):(
        <form onSubmit={request} aria-busy={busy}>
         <div className="public-form-heading"><span className="public-form-icon">{access?<ShieldCheck size={22}/>:<UserRound size={22}/>}</span><div><h2 id="registration-title">{access?t('Access your group','Ingia kwenye group yako'):t('Join the group','Jiunge kwenye group')}</h2><p>{access?t('Verify the number you used to join.','Hakiki namba uliyotumia kujiunga.'):t('Enter your name and WhatsApp number to join.','Weka jina lako na namba ya WhatsApp ili ujiunge.')}</p></div></div>
         {!access&&(
          <div className="public-field"><label htmlFor="name">{t('Full name','Jina lako')}</label><div className="public-input-wrap"><UserRound size={18} aria-hidden="true"/><input id="name" maxLength={80} autoComplete="name" placeholder={t('e.g. Amina John','Mfano: Amina John')} value={name} onChange={e=>setName(e.target.value)} required/></div></div>
         )}
         <div className="public-field"><label htmlFor="phone">{t('WhatsApp number','Namba ya WhatsApp')}</label><div className="public-input-wrap"><Smartphone size={18} aria-hidden="true"/><input ref={phoneInput} id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+255 7XX XXX XXX" value={phone} onChange={e=>setPhone(e.target.value)} aria-describedby="phone-hint" required/></div><small className="public-field-hint" id="phone-hint">{t('Include your country code.','Weka country code ya nchi yako.')}</small></div>
         {!access&&(
          <div className="public-consent">
           <label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/><span>{t('I agree to share my name and number in the VCF with verified group members.','Nakubali jina na namba yangu ziwekwe kwenye VCF ya watu waliojiunga na kujihakiki.')} <a href="/privacy" target="_blank" rel="noreferrer">{t('Privacy policy','Privacy policy')}</a></span></label>
           <label><input type="checkbox" checked={notify} onChange={e=>setNotify(e.target.checked)}/><span>{t('Notify me on WhatsApp when the file is ready.','Nipe taarifa WhatsApp VCF ikiwa tayari.')}</span></label>
          </div>
         )}
         {error&&<p role="alert" className="error">{errorText(error,sw)}</p>}
         <button type="submit" className="primary full public-submit" disabled={busy||!phone.trim()||(!access&&(!name.trim()||!consent))}>{busy?<LoaderCircle size={20} className="spin"/>:null}{busy?t('Please wait…','Subiri kidogo…'):access?t('Send verification code','Tuma code'):t('Join In','Jiunge')}<ArrowRight size={19}/></button>
         {!complete&&(
          <div className="public-switch"><span>{mode==='join'?t('Already joined?','Tayari umejiunga?'):t('New participant?','Mgeni?')}</span><button type="button" className="text-button" disabled={busy} onClick={()=>{setMode(mode==='join'?'access':'join');setError('')}}>{mode==='join'?t('Verify your number','Hakiki namba yako'):t('Join now','Jiunge sasa')}</button></div>
         )}
        </form>
       )}
       <div className="public-security"><ShieldCheck size={16}/><span>{t('Protected by WhatsApp verification','Usalama kwa WhatsApp verification')}</span></div>
      </section>
     )}

     {showForm&&(
      <section className="public-steps" aria-label={t('How it works','Jinsi inavyofanya kazi')}>
       {[
        [Users,t('Join','Jiunge'),t('Enter your details','Weka taarifa zako')],
        [ShieldCheck,t('Verify','Hakiki'),t('Confirm your number','Hakiki namba yako')],
        [Download,t('Connect','Connect'),t('Download when ready','Download ikikamilika')]
       ].map(([Icon,title,description])=>(
        <div key={title} className="public-step"><span className="public-step-icon"><Icon size={19}/></span><div><h4>{title}</h4><p>{description}</p></div></div>
       ))}
      </section>
     )}
    </div>
   </main>

   <footer className="public-footer">
    <span>© {new Date().getFullYear()} University Connection</span>
    <div className="footer-links">
     {c?.isMember&&!serviceError&&<><button className="text-button" onClick={async()=>{try{await api('logout',{});await refresh()}catch(e){setError(e.message)}}}><LogOut size={14}/>{t('Sign out','Toka')}</button><button className="text-button danger" onClick={withdraw}>{t('Remove my contact','Futa taarifa zangu')}</button></>}
     <a href="/privacy">{t('Privacy','Privacy')}</a><a href="/admin">{t('Admin','Admin')}<ArrowUpRight size={12}/></a>
    </div>
   </footer>
   {toast&&<div className="toast public-toast" role="status"><CheckCircle2 size={18}/>{toast}</div>}
   {verifiedPopup&&(
    <dialog ref={successDialog} className="verified-dialog" aria-labelledby="verified-title" onClose={()=>setVerifiedPopup(null)}>
     <div className="verified-popup-content">
      <VerifiedGroupMark src={verifiedPopup.profilePhotoUrl} name={verifiedPopup.name}/>
      {verifiedPopup.name&&<div className="verified-group-name">{verifiedPopup.name}</div>}
      <h2 id="verified-title">{t('You’re verified!','Umefanikiwa kuhakikiwa!')}</h2>
      <p>{t('Your WhatsApp number has been verified successfully. You are now part of the group.','Namba yako ya WhatsApp imehakikiwa. Sasa umejiunga kwenye group.')}</p>
      <button type="button" className="primary full" autoFocus onClick={()=>successDialog.current?.close()}>{t('Continue','Endelea')}<ArrowRight size={17}/></button>
     </div>
    </dialog>
   )}
  </div>
 )
}
