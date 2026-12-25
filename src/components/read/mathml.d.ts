/**
 * MathML Core elements for JSX. React DOM renders them in the MathML namespace inside <math>;
 * @types/react does not declare them yet. Only the elements the reading pages use are listed.
 */
import 'react';

type MathProps = React.HTMLAttributes<HTMLElement> & React.Attributes & {
  display?: 'block' | 'inline';
  mathvariant?: 'normal';
  stretchy?: 'true' | 'false';
  form?: 'prefix' | 'infix' | 'postfix';
  lspace?: string;
  rspace?: string;
};

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      math: MathProps;
      mrow: MathProps;
      mi: MathProps;
      mn: MathProps;
      mo: MathProps;
      mtext: MathProps;
      mfrac: MathProps;
      msqrt: MathProps;
      msub: MathProps;
      msup: MathProps;
      msubsup: MathProps;
      munder: MathProps;
      mover: MathProps;
      munderover: MathProps;
      mspace: MathProps & { width?: string };
    }
  }
}
