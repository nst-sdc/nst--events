import Image from 'next/image';
import Link from 'next/link';
import s from '../landing.module.css';

export const tekronEmblem = '/tekron/emblem.webp';

export function TekronBrand({ onClick }: { onClick?: () => void }) {
  return (
    <Link href="/tekron#home" onClick={onClick} className={s.brand} aria-label="Tekron home">
      <Image src={tekronEmblem} alt="" width={46} height={46} unoptimized />
      Tekron
    </Link>
  );
}
