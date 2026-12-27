'use client';
import {useEffect,useState} from 'react';
export default function SiteChrome(){
 const [show,setShow]=useState(false);
 useEffect(()=>{setShow(localStorage.getItem('vigil-cookie-notice')!=='seen');
  if(localStorage.getItem('vigil-analytics-opt-out')!=='1'&&!navigator.doNotTrack){fetch('/api/analytics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:location.pathname})}).catch(()=>{})}},[]);
 return <><style jsx global>{`
  .site-footer{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;justify-content:space-between;padding:24px}
  .site-footer nav{display:flex;flex-wrap:wrap;gap:10px 18px}
  .site-footer a{text-decoration:underline;text-underline-offset:3px}
  .cookie-notice{position:fixed;left:16px;right:16px;bottom:16px;z-index:50;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;padding:14px 16px;background:#fff;color:#14201c;border:1px solid #9fb3aa;border-radius:14px;box-shadow:0 12px 36px rgba(0,0,0,.18)}
  .cookie-notice a{text-decoration:underline;text-underline-offset:3px;margin-left:6px}
  small,.small,.caption{color:#40534b!important}
  table{display:block;max-width:100%;overflow-x:auto}
  @media (max-width:760px){body{overflow-x:hidden}.site-footer{flex-direction:column;align-items:flex-start;padding:20px 16px}.cookie-notice{left:10px;right:10px;bottom:10px}button,a.btn{min-height:44px}}
 `}</style><footer className="site-footer"><span>Vigil — advisory Stellar DeFi clearance. Unknown is not safe.</span><nav aria-label="Legal"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/privacy#cookies">Cookies</a><a href="/">Clearance check</a></nav></footer>
 {show&&<div className="cookie-notice" role="region" aria-label="Cookie notice"><span>Vigil uses essential cookies only. No advertising trackers.<a href="/privacy#cookies">Privacy</a></span><button className="btn small-btn" onClick={()=>{localStorage.setItem('vigil-cookie-notice','seen');setShow(false)}}>Understood</button></div>}</>
}
