import { type Html, html } from "./html.js";

// The Relevo lockup from assets/logo-horizontal-light.svg. Keep the outlines
// inline: reports work over file: without fonts or a neighboring assets folder.
export const BRAND = html`<svg class="logo" viewBox="0 0 514 96" role="img" aria-label="Paperfolk">
  <g transform="scale(6)">
    <path fill="#352219" d="M1 5.5 9 1V5L5 7.25V15L1 12.75Z M6 8 14 3.5V7.5L10 9.75V15L6 12.75Z"/>
    <path fill="#DB6900" d="M11 10.5 15 8.25V12.75L11 15Z"/>
  </g>
  <g fill="#352219" fill-rule="evenodd" transform="translate(108 26) scale(.92)">
    <path transform="translate(0 0)" d="M0 0H13V5C16 1 20 -1 27 -1H30Q49 -1 49 19V31Q49 51 30 51H27Q18 51 13 45V63L0 70Z M13 21V29Q13 39 22 39H27Q36 39 36 29V21Q36 11 27 11H22Q13 11 13 21Z"/>
    <path transform="translate(55 0)" d="M2 14Q3 -1 21 -1H28Q47 -1 47 17V50H34V44Q30 51 20 51H16Q0 51 0 36Q0 21 17 21H34V18Q34 10 26 10H22Q16 10 15 14Z M34 30H19Q13 30 13 35Q13 40 20 40H24Q34 40 34 31Z"/>
    <path transform="translate(110 0)" d="M0 0H13V5C16 1 20 -1 27 -1H30Q49 -1 49 19V31Q49 51 30 51H27Q18 51 13 45V63L0 70Z M13 21V29Q13 39 22 39H27Q36 39 36 29V21Q36 11 27 11H22Q13 11 13 21Z"/>
    <path transform="translate(165 0)" d="M49 29H13V31Q13 40 22 40H27Q34 40 35 35H48Q46 51 28 51H21Q0 51 0 30V20Q0 -1 21 -1H28Q49 -1 49 20Z M13 20H36V19Q36 10 27 10H22Q13 10 13 19Z"/>
    <path transform="translate(221 0)" d="M0 0H13V8Q17 0 27 0H33V13H25Q13 13 13 25V50H0Z"/>
    <path transform="translate(257 0)" d="M10 50V12H0V0H10V-2Q10 -20 29 -20H44L37 -9H30Q23 -9 23 -2V0H39V12H23V50Z"/>
    <path transform="translate(298 0)" d="M0 20Q0 -1 21 -1H29Q50 -1 50 20V30Q50 51 29 51H21Q0 51 0 30Z M13 21V29Q13 39 22 39H28Q37 39 37 29V21Q37 11 28 11H22Q13 11 13 21Z"/>
    <path transform="translate(355 0)" d="M0 -20H13V32Q13 38 19 38H24V50H16Q0 50 0 34Z"/>
    <path transform="translate(384 0)" d="M0 -20H13V19H17L34 0H50L29 24 51 50H34L17 31H13V50H0Z"/>
  </g>
</svg>`;

// These are decorative stock illustrations from the landing, assigned by
// position only. No profile details or customer text enter their geometry.
const PORTRAITS = [
  html`<svg class="portrait" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#efbf86" d="M0 0h48v48H0z"/>
    <path fill="#2a231f" d="M6 38Q9 34 10 24C10 10 17 6 24 6Q38 6 38 25Q39 35 44 38Q45 48 29 48H9Z"/>
    <path fill="#fff2d6" stroke="#2a231f" stroke-width="1.3" d="M18 29V36L10 40L14 50H37L39 40L28 36V30Z"/>
    <path fill="#2a231f" d="M18 31L28 34V36L24 38L18 33Z"/>
    <path fill="#fff2d6" stroke="#2a231f" stroke-width="1.4" d="M15 20Q11 19 13 24Q14 26 16 26C18 36 31 37 33 26L34 16Q26 17 21 11Q18 20 15 20Z"/>
    <path fill="none" stroke="#2a231f" stroke-linecap="round" stroke-width="1.25" d="M19 19l3-.5M28 18.5L31 19M26 21l.8 4h-1.6m-2.2 3q2 2 5 0"/>
    <path d="M20 21h1.7v2.3H20zm8 0h1.7v2.3H28zM2 50Q6 39 15 38L22 49H27L32 37Q41 38 46 50Z" fill="#2a231f"/>
    <circle cx="15" cy="27.5" r="1.5" fill="#ffe4a9"/>
  </svg>`,
  html`<svg class="portrait" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#b9cbc3" d="M0 0h48v48H0z"/>
    <path fill="#24251f" d="M3 49Q8 38 19 36L29 36Q43 40 45 49M12 25L10 15C7 9 13 6 17 7C20 2 26 3 28 5C34 3 40 10 36 14L34 23Z"/>
    <path fill="#fbe8c7" stroke="#27241e" stroke-width="1.5" d="M29 30V38Q24 44 18 38L19 28Z M14 21Q10 19 12 24Q13 27 16 27L20 32L32 31L34 13Q28 16 18 13L16 21Z"/>
    <path fill="#28251e" d="M16 21L19 27Q25 23 30 27L34 23Q35 35 26 35Q16 35 16 21"/>
    <g fill="none" stroke="#27241e" stroke-width="1.5"><circle cx="20.5" cy="20.5" r="3.5"/><circle cx="31" cy="20.5" r="3.5"/><path d="M24 20h3.5M14 19l3 1M26 21v3l2 1"/></g><path stroke="#ffffe3" stroke-width="1.25" fill="none" d="M24 29q2 2 5-.5M14 39q9 11 19 0"/>
  </svg>`,
  html`<svg class="portrait" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#edc8af" d="M0 0h48v48H0z"/>
    <path fill="#241f20" d="M9 29Q3 25 7 20C3 13 9 9 12 10C12 5 18 4 21 6C26 1 32 6 32 8C40 7 42 13 40 17C46 24 40 29 37 30C38 38 27 37 24 33C18 39 9 37 9 29"/>
    <path fill="#c28861" stroke="#26221e" stroke-width="1.5" d="M18 29V37L10 40L15 51H36L40 41L29 36V29Z"/>
    <path fill="#c28861" stroke="#241e19" stroke-width="1.5" d="M15 21Q12 18 12 23Q13 26 15 26Q18 34 24 34Q31 34 33 25Q36 25 36 21Q35 19 32 21L31 17Q26 18 24 14Q20 19 16 18Z"/>
    <path d="M17 21l4-1m6 0 3 1M23 23l-1 3h2" fill="none" stroke="#281e16" stroke-linecap="round" stroke-width="1.3"/>
    <path fill="#281e16" d="M19 22h1.6v2H19zm8 0h1.6v2H27z"/><path fill="#fff6d8" d="M21 28H27Q24 32 21 28M5 48Q6 40 16 37Q24 47 32 37Q43 40 44 48Z"/>
    <g stroke="#ffd488" fill="none" stroke-width="1.3"><circle cx="14" cy="27" r="2"/><circle cx="34" cy="27" r="2"/></g>
  </svg>`,
  html`<svg class="portrait" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#c8d1de" d="M0 0h48v48H0z"/>
    <path fill="#242528" d="M8 50Q8 39 21 36H28Q41 39 42 50M12 26Q6 20 11 13Q10 6 21 7Q28 1 37 8L35 11Q41 13 34 19L32 26Z"/>
    <path fill="#fff3d8" stroke="#252627" stroke-width="1.5" d="M19 30V37L24 41L29 37V30Z M15 22Q11 19 12 24Q12 26 15 26Q15 34 23 35Q32 34 33 26C36 27 37 20 33 22L30 15Q24 20 17 18Z"/>
    <path d="M18 21h3m5 0h3m-6 2-1 4h2m-3 2q2 2 5 0" stroke="#242528" stroke-width="1.4" stroke-linecap="round" fill="none"/><path fill="#242528" d="M18 23h2v2h-2zm9 0h2v2h-2z"/>
    <path fill="#fff3d8" d="M13 38 18 36 24 41 18 45Z M24 41 30 36 35 39 30 45Z"/>
  </svg>`,
  html`<svg class="portrait" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#dbceb6" d="M0 0h48v48H0z"/>
    <path fill="#3a2a21" d="M7 17Q4 6 14 6Q17 2 23 7Q40 6 37 26Q35 34 25 35Q11 38 9 27Z"/>
    <path fill="#ffeaca" stroke="#36271f" stroke-width="1.4" d="M18 29V37L10 40L15 51H34L39 40L29 37V29Z M13 16Q22 17 29 11L33 22Q36 18 36 23Q36 26 33 26Q29 36 22 34Q12 33 13 16Z"/>
    <path fill="none" stroke="#36271f" stroke-width="1.4" stroke-linecap="round" d="M17 19l3-.5m5 0 3 .5M22 22l-1 4h2m-3 2q3 3 6 0"/>
    <path fill="#36271f" d="M17 21h1.7v2.3H17zm9 0h1.7v2.3H26zM2 48Q7 39 16 37L24 41L31 37Q39 38 44 48Z"/><circle cx="33" cy="27" r="1.7" fill="#ffe5a0"/>
  </svg>`,
];

export function portrait(index: number): Html {
  return PORTRAITS[index % PORTRAITS.length] as Html;
}
