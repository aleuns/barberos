import { FastifyInstance } from 'fastify';
import { getPublicAccountBySlug } from '../lib/account';

export async function registerPublicRoutes(app: FastifyInstance) {
  app.get('/public/accounts/:slug', async (request, reply) => {
    const params = request.params as { slug: string };
    const account = await getPublicAccountBySlug(params.slug);

    if (!account) {
      return reply.notFound('Cuenta no encontrada');
    }

    return { account };
  });
}