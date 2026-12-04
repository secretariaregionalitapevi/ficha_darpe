'use strict';
(() => {
 if('serviceWorker' in navigator)navigator.serviceWorker.register('/ficha_darpe/sw.js',{scope:'/ficha_darpe/',updateViaCache:'none'}).catch(()=>{});
 // Keep installation available in the browser menu without adding page controls or promotions.
 window.addEventListener('beforeinstallprompt',event=>event.preventDefault());
})();
