# Registro de producción Vitalicio

App para registrar producciones (materia prima recibida, merma y formatos obtenidos) en una Google Sheets.

- `/` panel de registro, pensado para el teléfono de cocina.
- `/admin` panel de administración: rendimientos, registros por revisar, correcciones, materias primas y formatos.

## Cómo está armada

| Parte | Qué hace |
|---|---|
| `public/` | Los dos paneles. Guardan borrador y pendientes en el teléfono y funcionan sin señal. |
| `netlify/functions/` | Clave de acceso, lectura de la factura y paso hacia la planilla. Rehace los cálculos y validaciones. |
| `apps-script/Code.gs` | Vive dentro de la Google Sheets. Escribe las filas y guarda las fotos en Drive. |

Todos los pesos se guardan en kg. Nada se borra: un registro se corrige o se anula, y el cambio queda en la hoja `CAMBIOS`.

## Puesta en marcha

### 1. Planilla

1. En la Google Sheets, abre **Extensiones > Apps Script**, borra lo que haya y pega `apps-script/Code.gs`.
2. Elige la función `configurar`, presiona **Ejecutar** y acepta los permisos. Crea las hojas que falten y la carpeta de fotos, y muestra `APPS_SCRIPT_SECRETO` en el registro de ejecución.
3. **Implementar > Nueva implementación > Aplicación web**. Ejecutar como: **Yo**. Quién tiene acceso: **Cualquier usuario**. Copia la URL terminada en `/exec`. Sin el secreto, esa URL rechaza todo.

Si después cambias `Code.gs`, usa **Administrar implementaciones > Editar > Nueva versión** para conservar la URL.

### 2. Netlify

Conecta este repositorio con **Base directory** `produccion`. En **Environment variables** agrega:

| Variable | Valor |
|---|---|
| `APPS_SCRIPT_URL` | La URL `/exec` del paso anterior |
| `APPS_SCRIPT_SECRETO` | El secreto que mostró `configurar` |
| `CLAVE_REGISTRO` | Clave del equipo de cocina (mínimo 6 caracteres) |
| `CLAVE_ADMIN` | Clave de administración (mínimo 10 caracteres) |

La lectura de facturas usa el [AI Gateway de Netlify](https://docs.netlify.com/build/ai-gateway/overview/): no necesita clave propia y consume créditos del plan. Se activa después de la primera publicación. Para usar una cuenta propia de Claude, agrega `ANTHROPIC_API_KEY`.

Vuelve a publicar después de cargarlas. Ninguna va en el código ni en el navegador.

## Desarrollo

```
npm install
npm test
node test/servidor-local.mjs   # app completa con planilla y lectura simuladas
```
