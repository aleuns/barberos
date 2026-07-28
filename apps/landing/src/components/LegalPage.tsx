import { Scissors } from 'lucide-react';
import { appLoginUrl, productName } from '../data/config';
import { buildCommercialRegisterHref } from '../data/register';

type LegalSection = {
  title: string;
  body: string[];
};

const legalContactEmail = 'aleuns@gmail.com';
const legalUpdatedAt = '18 de julio de 2026';

const privacySections: LegalSection[] = [
  {
    title: '1. Qué es TurnoGestor',
    body: [
      'TurnoGestor es una plataforma SaaS para profesionales y organizaciones que necesitan administrar agenda, reservas online, clientes o pacientes, profesionales, sedes, prestaciones, operaciones, reportes y comunicaciones.',
      'A los efectos de esta política, TurnoGestor actúa como proveedor de tecnología y puede tratar datos personales vinculados a las cuentas que usan el servicio.',
    ],
  },
  {
    title: '2. Que datos recolectamos',
    body: [
      'Podemos recolectar datos de registro y uso de las cuentas, incluyendo nombre del negocio, nombre del titular, correo electronico, telefono, sucursales, configuraciones comerciales y operativas, y datos de acceso a la plataforma.',
      'Tambien podemos procesar informacion tecnica como direccion IP, navegador, dispositivo, paginas visitadas, eventos operativos, logs de seguridad y metricas basicas para mantener el servicio.',
    ],
  },
  {
    title: '3. Datos de cuentas, organizaciones y profesionales',
    body: [
      'Las cuentas usuarias pueden cargar información de sus organizaciones, sedes, profesionales, horarios, prestaciones, precios y configuraciones internas.',
      'Esos datos se usan para brindar las funcionalidades propias de la plataforma y permitir la operación diaria dentro de TurnoGestor.',
    ],
  },
  {
    title: '4. Datos de clientes o pacientes cargados por las cuentas',
    body: [
      'Las cuentas pueden cargar o recibir datos de clientes o pacientes, como nombre, teléfono, correo electrónico, historial de reservas y observaciones vinculadas a la prestación.',
      'En esos casos, la cuenta usuaria actúa como responsable principal de los datos y TurnoGestor como proveedor de la plataforma que permite almacenarlos y operarlos según sus instrucciones.',
    ],
  },
  {
    title: '5. Uso de WhatsApp, email y proveedores externos',
    body: [
      'La plataforma puede integrarse con proveedores externos para enviar comunicaciones operativas, como correos electronicos, recordatorios y mensajes de WhatsApp vinculados a turnos, confirmaciones, cancelaciones o gestiones similares.',
      'El uso de estos canales puede implicar que ciertos datos operativos se procesen a través de proveedores externos seleccionados por TurnoGestor o por la propia cuenta, según la configuración activa.',
    ],
  },
  {
    title: '6. Finalidad del tratamiento',
    body: [
      'Tratamos los datos para prestar el servicio contratado, autenticar accesos, administrar cuentas, habilitar agenda y reservas, procesar operaciones comerciales, brindar soporte, mejorar la estabilidad del sistema y prevenir usos indebidos.',
      'Tambien podemos usar datos agregados o tecnicos para analisis internos, monitoreo operativo, seguridad y mejora continua del producto.',
    ],
  },
  {
    title: '7. Conservacion',
    body: [
      'Los datos se conservan durante el tiempo necesario para prestar el servicio, cumplir obligaciones contractuales, atender requerimientos de soporte, resolver conflictos y mantener registros tecnicos o de seguridad razonables.',
      'Cuando una cuenta se desactiva o solicita baja, podremos conservar cierta informacion por plazos limitados cuando sea necesario por motivos operativos, legales o de resguardo.',
    ],
  },
  {
    title: '8. Seguridad',
    body: [
      'Aplicamos medidas tecnicas y organizativas razonables para proteger la informacion contra accesos no autorizados, perdida, alteracion o divulgacion indebida.',
      'Ningun sistema es absolutamente invulnerable, por lo que no puede garantizarse seguridad perfecta, aunque se trabaja para mantener un nivel adecuado de proteccion segun el tipo de servicio.',
    ],
  },
  {
    title: '9. Derechos del titular',
    body: [
      'Las personas titulares de datos personales pueden solicitar acceso, actualizacion, rectificacion o supresion de sus datos, segun corresponda y dentro del marco legal aplicable.',
      'Cuando los datos hayan sido cargados por una cuenta dentro de su base operativa, la solicitud puede requerir su intervención como responsable principal de la relación con el cliente, paciente o profesional.',
    ],
  },
  {
    title: '10. Contacto',
    body: [
      `Para consultas vinculadas a privacidad o proteccion de datos, podes escribir a ${legalContactEmail}.`,
    ],
  },
];

const termsSections: LegalSection[] = [
  {
    title: '1. Objeto del servicio',
    body: [
      'TurnoGestor ofrece una plataforma SaaS para profesionales y organizaciones que centraliza agenda, reservas, clientes o pacientes, profesionales, sedes, prestaciones, operaciones, reportes y comunicaciones.',
      'El servicio se brinda en modalidad online y puede evolucionar en sus funcionalidades, alcances, integraciones y planes comerciales con el tiempo.',
    ],
  },
  {
    title: '2. Uso por parte de organizaciones y cuentas usuarias',
    body: [
      'La plataforma está destinada a profesionales y organizaciones que gestionan su propia operación y administración.',
      'Cada cuenta es responsable de los usuarios que habilita, de los permisos internos que asigna y del uso que hagan sus integrantes dentro del sistema.',
    ],
  },
  {
    title: '3. Responsabilidades del usuario',
    body: [
      'La cuenta usuaria debe mantener la confidencialidad de sus accesos, cargar informacion licita y actualizada, y usar la plataforma conforme a la normativa aplicable y a estos terminos.',
      'No esta permitido usar el servicio para actividades ilegales, fraudulentas, spam, suplantacion, abuso de integraciones o cualquier uso que afecte la estabilidad o reputacion de la plataforma.',
    ],
  },
  {
    title: '4. Datos cargados por la cuenta usuaria',
    body: [
      'La cuenta usuaria es responsable por los datos que carga o importa en la plataforma, incluyendo clientes, profesionales, servicios, precios, turnos, ventas, inventario y comunicaciones operativas.',
      'TurnoGestor no revisa previamente cada dato cargado y no asume responsabilidad por errores, omisiones o decisiones tomadas por la cuenta usuaria con base en esa información.',
    ],
  },
  {
    title: '5. Comunicaciones con clientes',
    body: [
      'La cuenta usuaria es responsable de definir y usar correctamente sus canales de comunicación con clientes o pacientes, incluyendo correo electrónico, WhatsApp u otros medios habilitados en la plataforma.',
      'Cuando existan integraciones con proveedores externos, su disponibilidad puede depender tambien de condiciones tecnicas, comerciales o regulatorias de esos terceros.',
    ],
  },
  {
    title: '6. Planes, pruebas y pagos',
    body: [
      'TurnoGestor puede ofrecer distintos planes, pruebas, promociones o beneficios comerciales, sujetos a cambios, vigencia limitada o condiciones específicas.',
      'Los pagos, renovaciones, suspensiones por mora o cambios de plan se regiran por la configuracion comercial vigente al momento de la contratacion o renovacion.',
    ],
  },
  {
    title: '7. Disponibilidad del servicio',
    body: [
      'Se busca mantener la plataforma disponible y estable, pero pueden existir interrupciones, tareas de mantenimiento, errores, demoras o dependencias de infraestructura y terceros fuera del control razonable del servicio.',
      'TurnoGestor puede introducir mejoras, cambios técnicos o ajustes operativos cuando sea necesario para evolucionar el producto o proteger su funcionamiento.',
    ],
  },
  {
    title: '8. Propiedad intelectual',
    body: [
      'El software, diseño, marca, contenidos propios, código, interfaces y documentación de TurnoGestor pertenecen a sus titulares o licenciantes y se encuentran protegidos por la normativa aplicable.',
      'La contratacion del servicio no implica cesion de propiedad intelectual sobre la plataforma.',
    ],
  },
  {
    title: '9. Limitacion de responsabilidad',
    body: [
      'En la medida permitida por la ley, TurnoGestor no será responsable por daños indirectos, lucro cesante, pérdida de oportunidad, caídas de terceros, errores de carga de usuarios o decisiones tomadas por la cuenta usuaria.',
      'La responsabilidad del servicio, si correspondiera, se limitara razonablemente al marco de la relacion comercial aplicable y a la naturaleza del servicio contratado.',
    ],
  },
  {
    title: '10. Suspension o baja',
    body: [
      'TurnoGestor puede suspender o dar de baja cuentas en caso de incumplimientos graves, uso abusivo, riesgos de seguridad, fraudes, mora prolongada o requerimientos técnicos u operativos razonables.',
      'La cuenta usuaria tambien puede solicitar la baja del servicio conforme al esquema comercial vigente y a los procesos disponibles en cada etapa del producto.',
    ],
  },
  {
    title: '11. Contacto',
    body: [
      `Para consultas sobre estos terminos, escribi a ${legalContactEmail}.`,
    ],
  },
];

function LegalHeader({ title, eyebrow, description }: { title: string; eyebrow: string; description: string }) {
  return (
    <header className="border-b border-white/10 bg-[radial-gradient(circle_at_top,_rgba(176,122,70,0.2),_transparent_34%),linear-gradient(180deg,#171717_0%,#090909_100%)]">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
        <a href="/" className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full border border-gold/40 bg-gold/10 text-gold">
            <Scissors size={18} />
          </span>
          <span>
            <span className="block font-display text-2xl text-ivory">{productName}</span>
            <span className="block text-xs uppercase tracking-[0.32em] text-mist">Plataforma de gestión por especialidades</span>
          </span>
        </a>

        <div className="hidden items-center gap-3 sm:flex">
          <a href={buildCommercialRegisterHref()} className="rounded-full border border-gold/40 px-5 py-2.5 text-sm font-semibold text-ivory transition hover:border-gold hover:bg-gold/10">
            Probar gratis
          </a>
          <a href={appLoginUrl} className="rounded-full bg-gold px-5 py-2.5 text-sm font-semibold text-obsidian transition hover:bg-sand">
            Ingresar
          </a>
        </div>
      </div>

      <div className="mx-auto max-w-5xl px-4 pb-12 pt-6 sm:px-6 lg:px-8 lg:pb-16">
        <p className="text-xs uppercase tracking-[0.32em] text-gold/80">{eyebrow}</p>
        <h1 className="mt-4 font-display text-4xl leading-tight text-ivory sm:text-5xl">{title}</h1>
        <p className="mt-4 max-w-3xl text-sm leading-7 text-mist sm:text-base">{description}</p>
      </div>
    </header>
  );
}

function LegalSectionCard({ section }: { section: LegalSection }) {
  return (
    <section className="rounded-[1.75rem] border border-white/10 bg-white/[0.04] p-5 shadow-[0_24px_70px_rgba(0,0,0,0.28)] backdrop-blur sm:p-7">
      <h2 className="text-xl font-semibold text-ivory sm:text-2xl">{section.title}</h2>
      <div className="mt-4 space-y-4 text-sm leading-7 text-mist sm:text-[15px]">
        {section.body.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
    </section>
  );
}

export function PrivacyPage() {
  return (
    <div className="min-h-screen bg-obsidian text-ivory">
      <LegalHeader
        eyebrow="Politica de privacidad"
        title={`Cómo tratamos la información en ${productName}`}
        description={`Esta política resume cómo ${productName} trata datos vinculados al uso de la plataforma por parte de organizaciones, profesionales y clientes o pacientes cargados por las cuentas usuarias.`}
      />

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8 lg:py-16">
        <div className="space-y-5 sm:space-y-6">
          {privacySections.map((section) => (
            <LegalSectionCard key={section.title} section={section} />
          ))}
        </div>

        <div className="mt-8 rounded-[1.75rem] border border-gold/20 bg-gold/10 p-5 text-sm leading-7 text-sand sm:p-7">
          <p className="text-xs uppercase tracking-[0.28em] text-gold/80">Ultima actualizacion</p>
          <p className="mt-3">{legalUpdatedAt}</p>
        </div>
      </main>
    </div>
  );
}

export function TermsPage() {
  return (
    <div className="min-h-screen bg-obsidian text-ivory">
      <LegalHeader
        eyebrow="Terminos y condiciones"
        title={`Condiciones generales de uso de ${productName}`}
        description={`Estos términos explican las condiciones básicas de uso del servicio SaaS de ${productName} para profesionales y organizaciones.`}
      />

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-12 lg:px-8 lg:py-16">
        <div className="space-y-5 sm:space-y-6">
          {termsSections.map((section) => (
            <LegalSectionCard key={section.title} section={section} />
          ))}
        </div>

        <div className="mt-8 rounded-[1.75rem] border border-gold/20 bg-gold/10 p-5 text-sm leading-7 text-sand sm:p-7">
          <p className="text-xs uppercase tracking-[0.28em] text-gold/80">Ultima actualizacion</p>
          <p className="mt-3">{legalUpdatedAt}</p>
        </div>
      </main>
    </div>
  );
}
