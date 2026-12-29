const input: unknown = "value";
function foo(value: never) {
  return value;
}
const result = foo(input as never);
export { result };
