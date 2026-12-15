# Práctica de Seguridad Informática

## Alcance y seguridad

Laboratorio universitario local con VirtualBox, Kali Linux y Metasploitable 2. Las actividades de explotación quedan reservadas para la ejecución manual del estudiante y únicamente contra la VM `Metasploitable2` en la red Host-Only `192.168.56.0/24`.

No se realizaron exploits, sesiones remotas, cambios en Windows ni pruebas contra redes externas.

## Estado al 2026-11-27 01:17 -04:00

- Entorno y red: preparado y documentado.
- Aislamiento: corregido. Kali quedó con un único adaptador Host-Only; Metasploitable 2 ya lo usaba.
- Metasploitable 2: arrancó correctamente; IP DHCP real observada: `192.168.56.102`.
- Kali: arrancada con 2 GiB de RAM y recibió la IP DHCP real `192.168.56.103`.
- Conectividad host a ambas VMs: comprobada con cuatro respuestas ICMP por VM.
- La consola de Kali muestra correctamente el inicio de sesión tras corregir el monitor virtual principal. La verificación de herramientas y de conectividad desde Kali queda pendiente del inicio de sesión manual del estudiante.

Consulte `ESTADO_PROYECTO.md` para los siguientes pasos y `02_evidencias/` para las capturas reales.
