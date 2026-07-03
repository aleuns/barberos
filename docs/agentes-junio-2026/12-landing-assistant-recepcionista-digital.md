# LANDING_ASSISTANT — Recepcionista digital de BarberOS

## Objetivo

Documentar el estado funcional, técnico y de producto del canal `LANDING_ASSISTANT`, incorporado como asistente conversacional de la landing pública.

Este documento queda como guía para futuros agentes, para evitar que vuelvan a:

- duplicar lógica de reservas públicas;
- tratar el asistente como si fuera WhatsApp;
- poner configuración visual por barbería;
- leer `metadataJson` crudo desde frontend;
- agregar UI cargada o técnica para el usuario final;
- tocar pagos o providers sin necesidad.

## Resumen ejecutivo

`LANDING_ASSISTANT` es un canal conversacional propio de BarberOS que funciona desde la landing pública de cada cuenta/barbería.

No es WhatsApp.

No usa WhatsApp Cloud API.

No genera costo Meta.

No requiere login del cliente final.

El cliente conversa desde el widget de la landing. El asistente puede:

- guiar reservas;
- crear una solicitud pública en `CALENDAR_REQUEST`;
- crear un turno confirmado en `CALENDAR_AUTO`;
- derivar a WhatsApp o atención humana cuando la landing está en modo `WHATSAPP`;
- hacer handoff real al Centro de Conversaciones;
- permitir que un operador responda desde BarberOS sin usar WhatsApp API.

## Regla principal

```text
LANDING_ASSISTANT es un channel.
El bot es comportamiento.
Brisa/mascota es capa visual.
Conversaciones es la bandeja operativa.
```