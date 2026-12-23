// OpenShelf icon set. Inline SVG only: no fonts, no CDN, no network.
// Every icon is drawn on a 24x24 grid with currentColor so it follows the theme.
const ICO=(()=>{
 const line=(d,extra='')=>`<svg class="ico${extra?' '+extra:''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
 const solid=d=>`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor">${d}</svg>`
 const HEART='M12 20.3S4 15.4 4 9.9A4.4 4.4 0 0 1 12 7.1a4.4 4.4 0 0 1 8 2.8c0 5.5-8 10.4-8 10.4Z'
 const STAR='m12 3.6 2.6 5.4 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.9l5.9-.9Z'
 return {
  back:()=>line('<path d="M10 6l6 6-6 6"/>'),
  settings:()=>line('<path d="M4 7h9M18.5 7H20M4 17h3.5M13 17h7"/><circle cx="15.5" cy="7" r="2.4"/><circle cx="10" cy="17" r="2.4"/>'),
  search:()=>line('<circle cx="11" cy="11" r="6.3"/><path d="m16.1 16.4 4.4 4.4"/>'),
  download:()=>line('<path d="M12 4.2v9.6m0 0 3.8-3.8M12 13.8 8.2 10"/><path d="M5 19.4h14"/>'),
  heart:on=>on?solid(`<path d="${HEART}"/>`):line(`<path d="${HEART}"/>`),
  star:on=>on?solid(`<path d="${STAR}"/>`):line(`<path d="${STAR}"/>`),
  check:()=>line('<path d="m5.2 12.6 4.4 4.4L18.9 7.4"/>'),
  plus:()=>line('<path d="M12 5.4v13.2M5.4 12h13.2"/>'),
  external:()=>line('<path d="M13.6 4.8h5.6v5.6"/><path d="M19.2 4.8 11 13"/><path d="M18 14.4v4.2A1.4 1.4 0 0 1 16.6 20H5.4A1.4 1.4 0 0 1 4 18.6V7.4A1.4 1.4 0 0 1 5.4 6h4.2"/>'),
  trash:()=>line('<path d="M5 7h14M9.4 7V5.2h5.2V7"/><path d="M6.6 7l.8 12.1h9.2L17.4 7"/><path d="M10.4 10.6v5.4M13.6 10.6v5.4"/>'),
  refresh:()=>line('<path d="M19.2 12a7.2 7.2 0 1 1-2.3-5.3"/><path d="M19.6 4.6v4.2h-4.2"/>'),
  close:()=>line('<path d="M6.6 6.6l10.8 10.8M17.4 6.6 6.6 17.4"/>'),
  info:()=>line('<circle cx="12" cy="12" r="8.2"/><path d="M12 11v5.4"/><circle cx="12" cy="8" r="1" fill="currentColor" stroke="none"/>'),
  warn:()=>line('<path d="M12 4.6 3.6 19h16.8Z"/><path d="M12 9.6v4.4"/><circle cx="12" cy="16.6" r="1" fill="currentColor" stroke="none"/>'),
  shield:()=>line('<path d="M12 3.8 5 6.6v5c0 4 3 7.2 7 8.6 4-1.4 7-4.6 7-8.6v-5Z"/><path d="m9.2 12 2.1 2.1 3.6-3.9"/>'),
  cpu:()=>line('<rect x="7" y="7" width="10" height="10" rx="2.2"/><path d="M10 3.6v2M14 3.6v2M10 18.4v2M14 18.4v2M3.6 10h2M3.6 14h2M18.4 10h2M18.4 14h2"/>'),
  clock:()=>line('<circle cx="12" cy="12" r="8.2"/><path d="M12 7.4V12l3.2 2"/>'),
  layers:()=>line('<path d="m12 3.8 8 4.2-8 4.2-8-4.2Z"/><path d="m4 12.4 8 4.2 8-4.2"/><path d="m4 16.6 8 4.2 8-4.2"/>'),
  spark:()=>line('<path d="M12 4.2 13.7 10 19.4 11.7 13.7 13.4 12 19.2 10.3 13.4 4.6 11.7 10.3 10Z"/>'),
  play:()=>line('<path d="M9 6.4 18 12l-9 5.6Z"/>'),
  arrow:()=>line('<path d="M14 6l-6 6 6 6"/>')
 }
})()
