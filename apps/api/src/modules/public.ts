import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getPublicAccountBySlug } from '../lib/account';
import { sendMail } from '../lib/mail';

const contactLeadSchema = z.object({
  fullName: z.string().trim().min(2),
  barbershopName: z.string().trim().min(2),
  city: z.string().trim().min(2),
  whatsapp: z.string().trim().min(6),
  email: z.string().trim().email(),
  barbersCount: z.string().trim().min(1),
  locationsCount: z.string().trim().min(1),
  message: z.string().trim().optional().default(''),
});

export async function registerPublicRoutes(app: FastifyInstance) {
  app.get('/public/accounts/:slug', async (request, reply) => {
    const params = request.params as { slug: string };
    const account = await getPublicAccountBySlug(params.slug);

    if (!account) {
      return reply.notFound('Cuenta no encontrada');
    }

    return { account };
  });

  app.post('/public/contact', async (request, reply) => {
    const input = contactLeadSchema.parse(request.body ?? {});

    const text = [
      'Nuevo contacto desde la landing de Barber Manager',
      '',
      `Nombre: ${input.fullName}`,
      `Barberia: ${input.barbershopName}`,
      `Ciudad: ${input.city}`,
      `WhatsApp: ${input.whatsapp}`,
      `Email: ${input.email}`,
      `Cantidad de barberos: ${input.barbersCount}`,
      `Cantidad de sucursales/barberias: ${input.locationsCount}`,
      '',
      'Mensaje:',
      input.message || 'Sin mensaje adicional.',
    ].join('\n');

    await sendMail({
      to: 'info@barberos.fashion',
      subject: `Nuevo lead landing: ${input.barbershopName}`,
      text,
      html: `
        <h2>Nuevo contacto desde la landing de Barber Manager</h2>
        <p><strong>Nombre:</strong> ${input.fullName}</p>
        <p><strong>Barberia:</strong> ${input.barbershopName}</p>
        <p><strong>Ciudad:</strong> ${input.city}</p>
        <p><strong>WhatsApp:</strong> ${input.whatsapp}</p>
        <p><strong>Email:</strong> ${input.email}</p>
        <p><strong>Cantidad de barberos:</strong> ${input.barbersCount}</p>
        <p><strong>Cantidad de sucursales/barberias:</strong> ${input.locationsCount}</p>
        <p><strong>Mensaje:</strong></p>
        <p>${input.message || 'Sin mensaje adicional.'}</p>
      `,
    });

    return reply.send({ ok: true });
  });
}