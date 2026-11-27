import type { Link } from './types.ts'

/**
 * Contact destinations. Set a value to make its action appear on the Connect
 * page; leave it undefined and nothing is rendered. Only confirmed, working
 * URLs belong here.
 */
const contact: Record<string, string | undefined> = {
  Email: 'mailto:nityanth.maramreddy@gmail.com',
  LinkedIn: 'https://www.linkedin.com/in/nityanth-maramreddy-7ba0a2208/',
  Résumé: '/resume.pdf',
  GitHub: 'https://github.com/Back-Nit1',
}

export const contactLinks: Link[] = Object.entries(contact).flatMap(([label, url]) =>
  url ? [{ label, url }] : [],
)
