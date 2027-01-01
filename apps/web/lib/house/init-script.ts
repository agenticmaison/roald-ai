// Runs in the head, before anything is drawn. Says whether the live model can
// be used, and hides the words until they fall into place. They show after
// four seconds even if nothing else on the page runs.
export const MOTION_INIT_SCRIPT = `(()=>{if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;const c=document.documentElement.classList;if("WebGL2RenderingContext"in window)c.add("moving");if(!location.hash){c.add("waiting");setTimeout(()=>c.remove("waiting"),4000)}})()`;
