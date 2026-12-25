// The address people open: wedding-show.pages.dev. It hands everything to the wedding-show Worker, which asks for the password.
export default { fetch: (request, env) => env.SHOW.fetch(request) };
