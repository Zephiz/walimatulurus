// The address that people open. It hands everything to the Worker of the app (scripts/address.mjs says which one), which asks for the password.
export default { fetch: (request, env) => env.SHOW.fetch(request) };
