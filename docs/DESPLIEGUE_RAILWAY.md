# VisorDatosSIG en Railway y Neon

Estado verificado el 19 de noviembre de 2026.

## Acceso

https://proyecto-sig-production-6e8b555c.up.railway.app

Iniciar sesion con los usuarios y contrasenas existentes. Se conservaron los
hashes PBKDF2, sales, estados y roles. El acceso publicado funciona con la PC
apagada. Cloudflare esta detenido.

En Android se puede abrir la URL desde Chrome y utilizar la PWA. En la APK,
Cambiar servidor debe apuntar a esa misma URL HTTPS. No se recompilo la APK.

## Servicios y configuracion

- Web: servicio proyecto-SIG del proyecto resilient-education, Railway.
- Entorno: Production; .NET 10.
- Base: proyecto VisorDatosSIG de Neon, plan gratuito, PostgreSQL 18 y PostGIS.
- ID Neon: shy-wildflower-46506798; base neondb; rama main.
- Conexion Web: rol visordatos_app, lectura/escritura sobre public, sin privilegios administrativos.
- Variables: Database__Provider=PostgreSql y ConnectionStrings__DefaultConnection.
- Conexion PostgreSQL cifrada con SSL Mode=VerifyFull; el secreto esta en Railway.
- El proveedor predeterminado del codigo sigue siendo SqlServer para el entorno
  local que ya usa User Secrets. La base local permanece disponible.

Railway termina TLS en su borde. Un Nginx local reemplaza las cabeceras de
esquema y reenvia a Kestrel en 127.0.0.1:8081. ASP.NET solo confia en loopback;
no necesita listas de IPs cambiantes de Railway. El puerto publico del
contenedor es PORT, normalmente 8080. El contenedor se ejecuta como app, sin
root. HTTPS publico y validacion TLS permanecen activos.

El SQL Server Express de prueba anterior quedo detenido y no es necesario
para este despliegue.

## Copia y cantidades

Se copiaron las 13 tablas dbo de SQL Server al nuevo proyecto Neon, incluyendo
usuarios, roles, menus y operaciones. Se verificaron conteos y SHA256 por tabla
antes de confirmar la transaccion. SQL Server no se modifico.

| Capa | Cantidad |
| --- | ---: |
| Manzanas | 863 |
| Lotes | 15280 |
| CodigosFijos | 6271 |
| Vias | 578 |

Hay 3 usuarios activos y 5 roles. La base ocupa aproximadamente 22 MB.
Las geometrias conservan su SRID. PostgreSQL almacena fechas con precision de
microsegundos; la verificacion compara datetime2 con esa precision e interpreta
sus valores sin zona como UTC. Las tareas usan xmin en Neon y conservan
rowversion en SQL Server.

Herramienta: tools/VisorDatosSIG.NeonMigration. Solo admite un destino sin
tablas de usuario y revierte la transaccion ante cualquier diferencia. Lee
User Secrets del origen y la conexion Neon por entrada oculta o entorno.
No escribe credenciales en archivos. No repetir la copia sobre la base publicada.

El respaldo SQL COPY_ONLY verificado se conserva fuera de Git en
.artifacts/sql-backups/VisorDatosSIG_railway_20261119_115620.bak.

## Pruebas realizadas

- 18 pruebas de regresion correctas.
- Login HTTPS real, cookie Secure/HttpOnly y logout verificados.
- Dashboard y API autenticada con los cuatro conteos correctos.
- GeoJSON real de las cuatro capas; Lotes con bbox.
- AGUILAR: 58 coincidencias en conexiones y 59 en todas las capas.
- La ruta del visor es /api/registros?capa=todas&q=AGUILAR.
- Geometria del resultado para Ver en mapa verificada.
- Visor, Registros, Usuarios, Mi perfil, Asignaciones y Monitoreo responden 200
  con sesion administrativa; el esquema de operaciones esta disponible.
- Escritura de fechas, identidades y rechazo de versiones obsoletas verificados
  con el rol limitado. Las filas de prueba se revirtieron.
- API sin sesion y despues del logout: 401. Diagnosticos de desarrollo: 404.
- HTTPS, HSTS y sustitucion de cabeceras falsas de esquema verificados.
- El usuario confirmo desde Android que puede entrar al Dashboard y ver el mapa.
- APK no probada ni recompilada en esta migracion.

Resultados tecnicos sin credenciales: .artifacts/neon/verificacion-https.json.

## Siguientes despliegues

Desde la raiz del repositorio:

    railway up --service proyecto-SIG --detach

El despliegue actual se hizo por CLI con los cambios del directorio de trabajo.
No se hicieron commits ni push automaticos. Antes de desplegar desde GitHub,
incluir los cambios de PostgreSQL, Dockerfile y deploy/railway en el commit.
Una version anterior que solo admita SQL Server no funcionara con esta conexion.

Railway sigue en prueba; Neon sigue en el plan gratuito. Revisar los limites
y la continuidad del alojamiento antes de agotar los creditos.
Las claves de sesion son locales al contenedor; un redeploy puede requerir
volver a iniciar sesion.
