# Acceso gratuito para pruebas

La Web y SQL Server se ejecutan en la PC. Cloudflare proporciona una URL HTTPS
temporal protegida por PIN al correo permitido. La PC debe permanecer encendida,
con Internet y ambos procesos activos. La base no se ha transferido a Railway.

## Reiniciar el acceso

Desde PowerShell 7, en la raiz del repositorio, iniciar la Web en una terminal:

```powershell
.\scripts\iniciar-web-publica.ps1
```

El script utiliza la conexion SQL existente mediante User Secrets o el entorno.
Ejecuta Production con los diagnosticos de desarrollo deshabilitados.
No muestra ni escribe la cadena de conexion.

En otra terminal, iniciar el tunel con el correo que debe tener acceso:

```powershell
& 'C:\Program Files (x86)\cloudflared\cloudflared.exe' tunnel --url http://127.0.0.1:8080 --allowed-mail 'TU_CORREO_AUTORIZADO'
```

Usar exactamente el correo autorizado. Compartir la URL `https://...trycloudflare.com`
que imprime ese proceso. La URL cambia al crear un nuevo tunel.

En Android, abrir la URL en Chrome con datos moviles. Completar el PIN de
Cloudflare y despues el login de VisorDatosSIG. En la APK, usar Cambiar servidor
con esa misma URL. La APK requiere comprobar este flujo en un telefono fisico.

## Verificacion del 19 de noviembre de 2026

- La Web local se inicio en Production en `127.0.0.1:8080`.
- Login autenticado, Dashboard y logout verificados contra el origen local.
- Cookie de sesion con Secure, HttpOnly y SameSite=Lax.
- API de capas autenticada con 863 manzanas, 15280 lotes, 6271 codigos fijos y 578 vias.
- Dashboard con los cuatro conteos y GeoJSON real de las cuatro capas verificados.
- AGUILAR devuelve 58 coincidencias en codigos fijos y 59 en todas las capas,
  usando `/api/registros?capa=todas&q=AGUILAR`, que es la ruta del visor.
- La URL publica redirige a Cloudflare Access y exige autenticacion por correo.
- Login y datos a traves del tunel despues del PIN, datos moviles y APK pendientes
  de verificacion interactiva. Las pruebas locales no acreditan esas pruebas.

El respaldo COPY_ONLY con checksum quedo validado por RESTORE VERIFYONLY en
`.artifacts/sql-backups/VisorDatosSIG_railway_20261119_115620.bak`.
Esa carpeta esta excluida de Git y Docker. Se conserva la base original.

Railway tiene el servicio Web preparado, pero sigue sin conexion SQL.
La cuenta mantiene los limites de prueba de 1 GB de RAM y 500 MB por volumen.
La migracion a SQL Server en Railway queda pendiente por la decision de no pagar.

Referencia de Cloudflare para el PIN por correo:
https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/#restrict-access-by-email
