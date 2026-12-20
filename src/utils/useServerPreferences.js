import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "./api.js";

export function useServerPreferences(preferences,initialRevision) {
  const serialized=JSON.stringify(preferences);
  const latest=useRef(serialized);
  const persisted=useRef(serialized);
  const revision=useRef(initialRevision);
  const pending=useRef(null);
  const timer=useRef(null);
  const [status,setStatus]=useState({kind:"saved",message:""});
  const flush=useCallback(()=>{
    clearTimeout(timer.current);
    if(pending.current)return pending.current;
    const work=async()=>{
      while(latest.current!==persisted.current) {
        const snapshot=latest.current;
        setStatus({kind:"saving",message:""});
        try {
          const result=await apiRequest("/api/preferences",{method:"PUT",body:{preferences:JSON.parse(snapshot),revision:revision.current}});
          revision.current=result.revision;
          persisted.current=snapshot;
        } catch(error) {
          setStatus({kind:"error",message:error.message,conflict:error.status===409});
          throw error;
        }
      }
      setStatus({kind:"saved",message:""});
    };
    const promise=work();
    pending.current=promise;
    promise.then(()=>{if(pending.current===promise)pending.current=null;},()=>{if(pending.current===promise)pending.current=null;});
    return promise;
  },[]);
  useEffect(()=>{
    latest.current=serialized;
    if(serialized!==persisted.current)timer.current=setTimeout(()=>flush().catch(()=>{}),350);
    return ()=>clearTimeout(timer.current);
  },[serialized,flush]);
  useEffect(()=>{
    function warn(event){if(latest.current!==persisted.current){event.preventDefault();event.returnValue="";}}
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[]);
  return {status,flush};
}
