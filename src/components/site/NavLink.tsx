'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { LinkPending } from '../LinkPending';

interface NavLinkProps {
  href: string;
  className?: string;
  /** Styles the link as a Button variant (with Button.module.css's .button class). */
  variant?: 'secondary';
  children: ReactNode;
}

/**
 * A header link that marks itself current for its section (aria-current). The pathname is request
 * data on dynamic routes, so under Cache Components the marking streams in behind Suspense; the
 * fallback is the same link, unmarked.
 */
export function NavLink(props: NavLinkProps) {
  return (
    <Suspense
      fallback={
        <Link href={props.href} className={props.className} data-variant={props.variant} data-size={props.variant ? 'md' : undefined}>
          <Label>{props.children}</Label>
        </Link>
      }
    >
      <CurrentLink {...props} />
    </Suspense>
  );
}

function CurrentLink({ href, className, variant, children }: NavLinkProps) {
  const pathname = usePathname();
  const current = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      className={className}
      data-variant={variant}
      data-size={variant ? 'md' : undefined}
      aria-current={current ? 'page' : undefined}
    >
      <Label>{children}</Label>
    </Link>
  );
}

/** The link's words, with a working ring after them while its page loads. */
function Label({ children }: { children: ReactNode }) {
  return (
    <span>
      {children}
      <LinkPending />
    </span>
  );
}
