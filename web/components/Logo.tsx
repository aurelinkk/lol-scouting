/**
 * Logo LoL Scouting : la ward. Un œil (la vision, ce que fait un scout dans LoL)
 * dessiné à la main plutôt que parfait (paupière haute appuyée, basse plus
 * courte), avec un losange hextech doré qui regarde vers le haut à droite.
 * Couleurs franches : encre, ivoire, or. Même dessin que app/icon.svg.
 */
const EYE = {
  upper: "M13 55C27 31 44 25 54 25c13 0 25 9 34 27",
  lower: "M27 64c9 9 18 12 27 12 9 0 17-3 24-9",
  iris: "M56 36 68.5 48.5 56 61 43.5 48.5Z",
};

/** Le dessin seul ; `lid` = couleur des paupières (par défaut celle du texte) */
export function Eye({ className, lid = "currentColor", iris = "var(--gold)" }: { className?: string; lid?: string; iris?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <path d={EYE.upper} fill="none" stroke={lid} strokeWidth="8" strokeLinecap="round" />
      <path d={EYE.lower} fill="none" stroke={lid} strokeWidth="6" strokeLinecap="round" />
      <path d={EYE.iris} fill={iris} />
    </svg>
  );
}

/** Icône : tuile encre, œil ivoire, losange or (identique dans les deux thèmes) */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <rect width="100" height="100" rx="22" fill="#0c111c" />
      <rect x="1" y="1" width="98" height="98" rx="21" fill="none" stroke="#ffffff" strokeOpacity=".07" strokeWidth="2" />
      <path d={EYE.upper} fill="none" stroke="#efe7d6" strokeWidth="8" strokeLinecap="round" />
      <path d={EYE.lower} fill="none" stroke="#efe7d6" strokeWidth="6" strokeLinecap="round" />
      <path d={EYE.iris} fill="#f2b440" />
    </svg>
  );
}

/** Nom : « LoL » discret, « scouting » dont le o est l'œil */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center text-[15px] font-semibold tracking-[-0.035em] ${className}`}>
      <span className="mr-[0.3em] font-normal text-ink-3">LoL</span>
      sc
      <Eye className="mx-[0.02em] inline-block size-[1.02em] translate-y-[0.06em]" />
      uting
    </span>
  );
}
