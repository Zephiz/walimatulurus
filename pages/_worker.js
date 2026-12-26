// The address people open, such as wedding-show.pages.dev. It hands everything to a Worker of the show (scripts/address.mjs says which one), which asks for the password.
export default { fetch: (request, env) => env.SHOW.fetch(request) };
