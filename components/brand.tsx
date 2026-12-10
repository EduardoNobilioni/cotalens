import Link from "next/link";
import type { Lang } from "@/lib/types";
import { dict } from "@/lib/i18n";

export function Brand({ lang = "pt", compact = false }: { lang?: Lang; compact?: boolean }) {
  return (
    <Link href="/" className="brand" aria-label="CotaLens">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/cotalens-logo.svg" alt="" className="brand-logo" width={38} height={38} />
      <span className="brand-text">
        <span className="brand-word">
          Cota<span className="brand-word-accent">Lens</span>
        </span>
        {!compact && <span className="brand-tag">{dict[lang].brandTag}</span>}
      </span>
    </Link>
  );
}
