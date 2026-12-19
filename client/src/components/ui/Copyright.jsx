// Copyright line shown on the login page and in the account menu.
export const COPYRIGHT = `\u00a9 ${new Date().getFullYear()} UniConnect`;
export const AUTHORS = 'Md Yeasin Hossain, Pallab Biswas';

export function Copyright({ className = '' }) {
  return (
    <p className={'copyright ' + className}>
      {COPYRIGHT}
      <br />
      Authors: {AUTHORS}
    </p>
  );
}
