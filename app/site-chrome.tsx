'use client';
import {useEffect,useState} from 'react';
export default function SiteChrome(){
 const [show,setShow]=useState(false);
 useEffect(()=>{setShow(localStorage.getItem('vigil-cookie-notice')!=='seen');
  if(localStorage.getItem('vigil-analytics-opt-out')!=='1'&&!navigator.doNotTrack){fetch('/api/analytics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:location.pathname})}).catch(()=>{})}},[]);
 return <><footer className="site-footer"><span>Vigil — advisory Stellar DeFi clearance. Unknown is not safe.</span><nav aria-label="Legal"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/">Clearance check</a></nav></footer>
 {show&&<div className="cookie-notice" role="region" aria-label="Cookie notice"><span>Vigil uses essential cookies only. No advertising trackers. <a href="/privacy#cookies">Privacy</a></span><button className="btn small-btn" onClick={()=>{localStorage.setItem('vigil-cookie-notice','seen');setShow(false)}}>Understood</button></div>}</>
}
