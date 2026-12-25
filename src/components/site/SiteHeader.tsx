import Link from 'next/link';
import type { ReactNode } from 'react';
import { site } from '@/config/site';
import buttonStyles from '../Button.module.css';
import { CloseIcon, MenuIcon } from '../icons';
import { BrandMark } from './BrandMark';
import { MobileMenu } from './MobileMenu';
import { NavLink } from './NavLink';
import { MAIN_NAV } from './nav';
import styles from './SiteHeader.module.css';

export interface SiteHeaderProps {
  /**
   * The account slot at the end of the nav. Defaults to <AccountLink signedIn={false} /> ("Sign in").
   * The signed-in state reads cookies, so pass it wrapped in <Suspense fallback={<AccountLink signedIn={false} />}>.
   */
  account?: ReactNode;
}

/** The top bar: brand, the main sections, and the account link; a disclosure menu on phones. */
export function SiteHeader({ account = <AccountLink signedIn={false} /> }: SiteHeaderProps) {
  const links = MAIN_NAV.map((item) => (
    <li key={item.href}>
      <NavLink href={item.href} className={styles.link}>
        {item.label}
      </NavLink>
    </li>
  ));

  return (
    <header className={styles.header}>
      <div className={`page ${styles.bar}`}>
        <Link href="/" className={styles.brand}>
          <BrandMark size={24} />
          <span>{site.name}</span>
          <span className="visually-hidden">, home</span>
        </Link>

        <nav aria-label="Main" className={styles.desktopNav}>
          <ul className={styles.list}>
            {links}
            <li className={styles.accountItem}>{account}</li>
          </ul>
        </nav>

        <MobileMenu
          className={styles.mobile}
          summaryClassName={`${buttonStyles.button} ${styles.menuButton}`}
          summaryVariant="secondary"
          summary={
            <>
              <MenuIcon size={16} className={styles.iconMenu} />
              <CloseIcon size={16} className={styles.iconClose} />
              <span>Menu</span>
            </>
          }
        >
          <nav aria-label="Main" className={styles.mobilePanel}>
            <ul className={styles.mobileList}>{links}</ul>
            <div className={styles.mobileAccount}>{account}</div>
          </nav>
        </MobileMenu>
      </div>
    </header>
  );
}

const accountClass = `${buttonStyles.button} ${styles.accountLink}`;

/** "Sign in" for visitors, "Account" for signed-in users, as a secondary button. The app's session check decides `signedIn`. */
export function AccountLink({ signedIn }: { signedIn: boolean }) {
  return signedIn ? (
    <NavLink href="/account" className={accountClass} variant="secondary">
      Account
    </NavLink>
  ) : (
    <NavLink href="/login" className={accountClass} variant="secondary">
      Sign in
    </NavLink>
  );
}
