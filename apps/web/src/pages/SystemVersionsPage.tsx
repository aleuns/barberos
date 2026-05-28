import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { SystemPageHeader, SystemSectionNav, formatDateTime, toneClass } from './SystemShared';

type VersionResponse = {
  product: string;
  environment: string;
  version: string;
  commitSha: string;
  buildDate: string;
  nodeVersion: string;
  prismaClientVersion: string;
  latestPrismaMigration: string | null;
  latestPrismaMigrationFinishedAt: string | null;
  warnings: string[];
  components: {
    root: { name: string; version: string };
    api: { name: string; version: string };
    web: { name: string; version: string };
    landing: { name: string; version: string };
  };
};

export function SystemVersionsPage() {
  const [snapshot, setSnapshot] = useState<VersionResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    void api.get<VersionResponse>('/system/version').then((response) => {
      setSnapshot(response.data);
      setLoadError(null);
    }).catch(() => {
      setLoadError('No pudimos cargar la versión técnica del sistema.');
    });
  }, []);

  if (!snapshot && !loadError) {
    return <div className="text-stone-500">Cargando versión del sistema...</div>;
  }

  if (!snapshot) {
    return <div className="text-sm text-rose-700">{loadError}</div>;
  }

  const cards = [
    { label: 'Producto', value: snapshot.version, detail: snapshot.product },
    { label: 'Ambiente', value: snapshot.environment.toUpperCase(), detail: 'Entorno operativo actual' },
    { label: 'Commit', value: snapshot.commitSha, detail: 'SHA corto del build desplegado' },
    { label: 'Build', value: formatDateTime(snapshot.buildDate), detail: 'Fecha declarada del build' },
    { label: 'Node', value: snapshot.nodeVersion, detail: 'Versión de Node.js en runtime' },
    { label: 'Prisma', value: snapshot.prismaClientVersion, detail: snapshot.latestPrismaMigration ?? 'Sin migración detectada' },
  ];

  const components = [
    { label: 'Root', value: snapshot.components.root.version, detail: snapshot.components.root.name },
    { label: 'API', value: snapshot.components.api.version, detail: snapshot.components.api.name },
    { label: 'Web', value: snapshot.components.web.version, detail: snapshot.components.web.name },
    { label: 'Landing', value: snapshot.components.landing.version, detail: snapshot.components.landing.name },
  ];

  return (
    <div className="space-y-6">
      <SystemPageHeader title="Versiones" description="Versión de producto, componentes, metadata de build y última migración conocida de Prisma para identificar claramente qué release está corriendo." />
      <SystemSectionNav section="configuration" />
      {snapshot.warnings.length > 0 ? (
        <div className={`rounded-3xl border p-4 text-sm ${toneClass('warning')}`}>
          <p className="font-semibold">Advertencias técnicas</p>
          <div className="mt-2 space-y-1">
            {snapshot.warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </div>
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => (
          <div key={card.label} className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{card.label}</p>
            <p className="mt-3 break-words font-display text-2xl leading-tight text-ink md:text-[2rem]">{card.value}</p>
            <p className="mt-2 text-sm text-stone-600">{card.detail}</p>
          </div>
        ))}
      </div>
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-display text-2xl text-ink">Componentes</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {components.map((component) => (
            <div key={component.label} className="rounded-2xl bg-sand px-5 py-4 text-stone-800">
              <p className="text-xs uppercase tracking-[0.18em] text-stone-500">{component.label}</p>
              <p className="mt-2 text-xl font-semibold md:text-2xl">{component.value}</p>
              <p className="mt-1 text-sm">{component.detail}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <h2 className="font-display text-2xl text-ink">Base de datos</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Última migración Prisma aplicada</p>
            <p className="mt-2 break-all text-base font-semibold text-stone-900 md:text-lg">{snapshot.latestPrismaMigration ?? 'Sin datos'}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Aplicada en</p>
            <p className="mt-2 text-lg font-semibold text-stone-900">{formatDateTime(snapshot.latestPrismaMigrationFinishedAt)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}