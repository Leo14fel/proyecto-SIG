# Errores y soluciones

## Kali no completó el arranque observado

- Evidencia: la consola real de Kali permaneció en la pantalla de arranque durante la observación.
- Causa probable respaldada por el diagnóstico: al iniciar ambas VMs el host solo tenía 0.78 GiB de RAM libre, frente a 4 GiB asignados a Kali y 512 MiB a Metasploitable 2.
- Acción realizada: se solicitó apagado normal de Kali; quedó apagada. Posteriormente, con autorización, se redujo su RAM de 4 GiB a 2 GiB y se volvió a iniciar. Recibió la IP DHCP `192.168.56.103` y respondió a cuatro pings desde el host.
- Causa adicional identificada: Guest Additions registraba que el primer monitor virtual estaba deshabilitado (`VERR_INVALID_PARAMETER`), lo que producía fondo negro aunque la VM y su red estuvieran activas.
- Solución aplicada: se habilitó el monitor 0 con una sugerencia de vídeo 1280x800x32 de VirtualBox. La consola volvió a mostrar el formulario de inicio de sesión.
- Próximo paso manual: iniciar sesión y capturar `ip -4 addr`, `ip route`, `msfdb status` y `msfconsole`.

## Apagado ACPI de Metasploitable 2 sin efecto inmediato

- Evidencia: tras la señal ACPI y una espera de 20 segundos, VirtualBox seguía informando `VMState="running"`.
- Impacto: la VM permanece encendida pero solo conectada a la red Host-Only aislada.
- Acción manual recomendada: desde la consola de Metasploitable 2, iniciar sesión y apagarla de forma normal cuando termine la práctica. No se aplicó apagado forzoso.

## Extracción de texto del PDF

- `pdftotext` del entorno local falló por un conflicto de DLL. La guía se revisó visualmente en sus tres páginas y se extrajo con una biblioteca alternativa. No afecta el laboratorio.
