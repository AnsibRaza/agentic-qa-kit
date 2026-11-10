/** The "allowed" and "other" hosts of the synthetic fixture app. They differ in host and port. */
export const ALLOWED_PORT = 4173;
export const OTHER_PORT = 4174;
export const ALLOWED_HOST = `localhost:${ALLOWED_PORT}`;
export const OTHER_HOST = `127.0.0.1:${OTHER_PORT}`;
export const ALLOWED_ORIGIN = `http://${ALLOWED_HOST}`;
export const OTHER_ORIGIN = `http://${OTHER_HOST}`;
