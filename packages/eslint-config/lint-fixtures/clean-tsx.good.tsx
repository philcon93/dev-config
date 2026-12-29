export function Hello({ input }: { input: unknown }) {
  const value = input as string;
  return <p>{value}</p>;
}
