export function PageHead({ title, lede }: { title: string; lede?: string }) {
  return (
    <>
      <p className="kicker">Agent Foundation · {title}</p>
      <h1>{title}</h1>
      {lede ? <p className="lede">{lede}</p> : null}
    </>
  );
}
