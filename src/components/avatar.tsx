/** Round profile photo, or initials when there's no photo. */
export function Avatar({
  photoPath,
  name,
  size = 40,
}: {
  photoPath?: string | null;
  name: string;
  size?: number;
}) {
  const style = { width: size, height: size };
  if (photoPath) {
    const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${photoPath}`;
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" style={style} className="rounded-full object-cover" />;
  }
  return (
    <span
      style={{ ...style, fontSize: size * 0.4 }}
      className="inline-flex items-center justify-center rounded-full bg-navy/10 font-semibold text-navy"
      aria-hidden="true"
    >
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}
