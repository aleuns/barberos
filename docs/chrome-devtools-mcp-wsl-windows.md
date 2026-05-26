# Chrome DevTools MCP en WSL con Chrome en Windows

Guia operativa para usar `chrome-devtools-mcp` cuando el repo corre en WSL pero el navegador real vive en Windows.

Tambien deja los pasos para replicar la configuracion en otra maquina.

## Escenario recomendado

- VS Code conectado al workspace dentro de WSL.
- Codigo y terminales corriendo en Linux.
- Google Chrome instalado en Windows.
- `chrome-devtools-mcp` configurado en el perfil local de VS Code en Windows.

Este escenario evita arrancar el servidor MCP dentro del host remoto de WSL, que no es donde vive el navegador.

## Regla clave

- Si Chrome esta en Windows, `chrome-devtools` va en el `User mcp.json` local de Windows.
- Si Chrome estuviera dentro de WSL, recien ahi iria en el `Remote User mcp.json` de WSL.

No mezclar:

- `mcp.json` de Windows con rutas Linux como `/home/alejandro/...`
- `mcp.json` remoto de WSL para controlar un Chrome que vive en Windows

## Archivos de configuracion

Configuracion local de Windows:

```text
C:\Users\Alejandro\AppData\Roaming\Code\User\mcp.json
```

Configuracion remota de WSL para este repo:

```text
/home/alejandro/.vscode-server/data/User/mcp.json
```

En este escenario, el archivo remoto de WSL no debe incluir `chrome-devtools`.

## Configuracion validada en esta maquina

Version de Node validada en Windows:

```powershell
node -v
```

Resultado esperado: `v20.19.0` o superior. En esta maquina se valido con `v24.16.0`.

Contenido recomendado para el `mcp.json` local de Windows:

```json
{
  "servers": {
    "mcp-server-mercadopago": {
      "type": "http",
      "url": "https://mcp.mercadopago.com/mcp"
    },
    "chrome-devtools": {
      "type": "stdio",
      "command": "npx",
      "args": [
        "-y",
        "chrome-devtools-mcp@latest",
        "--autoConnect",
        "--experimentalPageIdRouting",
        "--no-usage-statistics",
        "--no-performance-crux"
      ]
    }
  },
  "inputs": []
}
```

Notas sobre esta configuracion:

- `--autoConnect` reutiliza el Chrome real de Windows.
- `--experimentalPageIdRouting` ayuda cuando hay varias pestañas o sesiones.
- `--no-usage-statistics` desactiva telemetria del servidor MCP.
- `--no-performance-crux` evita consultas a CrUX durante mediciones de performance.

## Preparacion de Chrome en Windows

1. Abrir Google Chrome en Windows.
2. Ir a `chrome://inspect/#remote-debugging`.
3. Habilitar remote debugging.
4. Dejar Chrome abierto.

Sin ese paso, `--autoConnect` no encuentra el navegador.

## Preparacion de VS Code

1. Abrir el proyecto en WSL como siempre.
2. Editar el `User mcp.json` local de Windows, no el remoto.
3. Ejecutar `MCP: List Servers`.
4. Buscar `chrome-devtools`.
5. Elegir `Start` o `Restart`.
6. Aceptar el trust prompt si VS Code lo muestra.

## Validacion rapida

Prompts utiles para validar conexion:

```text
Abrí https://example.com con chrome-devtools y decime el título de la página.
```

```text
Abrí https://app.barberos.fashion/app/configuracion y decime qué estado muestra para el segundo factor.
```

Resultado esperado en esta maquina:

- el servidor logra abrir la URL en Chrome de Windows
- se puede listar o seleccionar la pestaña
- se puede leer la pagina `https://app.barberos.fashion/app/configuracion`
- en la prueba hecha durante esta sesion se confirmo que la pantalla cargaba en modo `SUPERADMIN` y seguia mostrando el aviso rojo de 2FA pendiente

## Errores observados y significado

### Error: `/usr/bin/env: 'node': No such file or directory`

VS Code estaba intentando arrancar el servidor en el host remoto equivocado o sin `node` visible en PATH.

Accion:

- revisar si `chrome-devtools` fue agregado en el `mcp.json` remoto de WSL
- mover la configuracion al `mcp.json` local de Windows si Chrome vive en Windows

### Error: `does not support Node v20.11.1`

La version de Node era demasiado vieja para `chrome-devtools-mcp@1.0.1`.

Accion:

- actualizar Node en Windows a `20.19.0` o superior

### Warning de ruta UNC al iniciar `CMD.EXE`

VS Code o `npm` intentaron arrancar desde una ruta remota tipo `\\wsl.localhost\...`.

Esto es otro sintoma de mezcla entre host remoto y configuracion local.

Accion:

- mantener `chrome-devtools` solo en el perfil local de Windows para este escenario

## Como actualizar Node en Windows

Opcion simple con `winget`:

```powershell
winget upgrade OpenJS.NodeJS.LTS
```

Si no estuviera instalado:

```powershell
winget install OpenJS.NodeJS.LTS
```

Verificar despues:

```powershell
node -v
npm -v
```

## Pasos para replicarlo en otra maquina

1. Instalar VS Code en Windows.
2. Instalar WSL si el repo va a correr en Linux.
3. Instalar Google Chrome en Windows.
4. Instalar Node LTS en Windows y verificar `node -v` con `20.19.0` o superior.
5. Abrir el proyecto desde VS Code conectado a WSL.
6. Crear o editar el archivo `C:\Users\<usuario>\AppData\Roaming\Code\User\mcp.json`.
7. Agregar la entrada `chrome-devtools` con `command: "npx"` y los argumentos validados.
8. Abrir Chrome en Windows y habilitar `chrome://inspect/#remote-debugging`.
9. En VS Code ejecutar `MCP: List Servers` y arrancar `chrome-devtools`.
10. Probar con una URL publica simple y despues con una URL real del sistema.

## Checklist de diagnostico

- `chrome-devtools` figura en el `User mcp.json` local de Windows
- `chrome-devtools` no figura en el `mcp.json` remoto de WSL
- `node -v` en Windows da `20.19.0` o superior
- Chrome de Windows esta abierto
- remote debugging esta habilitado en `chrome://inspect/#remote-debugging`
- VS Code muestra el servidor `chrome-devtools` como iniciado
- un prompt simple logra abrir una URL y leer contenido

## Cuando usar otra configuracion

Si no queres reutilizar tu Chrome real de Windows y preferis una instancia temporal controlada por MCP, se puede usar esta variante:

```json
{
  "servers": {
    "chrome-devtools": {
      "type": "stdio",
      "command": "npx",
      "args": [
        "-y",
        "chrome-devtools-mcp@latest",
        "--headless",
        "--isolated",
        "--experimentalPageIdRouting",
        "--no-usage-statistics",
        "--no-performance-crux"
      ]
    }
  }
}
```

Esa opcion sirve para pruebas mas aisladas, pero no reutiliza sesion, cookies ni ventanas ya abiertas del Chrome principal.