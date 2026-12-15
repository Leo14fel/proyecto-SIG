# Diagnóstico del entorno

Fecha de comprobación: 2026-11-27, zona horaria -04:00.

| Elemento | Resultado real | Estado |
|---|---|---|
| Sistema anfitrión | Windows 11 Home, 64 bits, versión 10.0.26200 (compilación 26200) | Disponible |
| RAM física | 15.39 GiB | Disponible |
| RAM libre al diagnóstico | 2.26 GiB; 2.25 GiB al cierre | Insuficiente para arrancar con holgura Kali configurado con 4 GiB y otras cargas abiertas |
| Disco C: | 475.85 GiB total; 88.99 GiB libres inicialmente y 97.59 GiB al cierre | Disponible |
| Virtualización de firmware | Habilitada | Disponible |
| Hipervisor | Presente | Disponible |
| VirtualBox | 7.2.20r175154 | Disponible |
| Adaptador de laboratorio | VirtualBox Host-Only Ethernet Adapter, activo | Disponible |
| Red Host-Only | 192.168.56.1/24 en el host; DHCP de VirtualBox activo | Disponible |
| Kali Linux | `kali-linux-2026.2-virtualbox-amd64`, 2 GiB RAM, 2 CPU | Arrancada; red DHCP operativa |
| Metasploitable 2 | `Metasploitable2`, 512 MiB RAM, 1 CPU | Arrancó correctamente |
| Otros gestores de VMs | No se detectaron ejecutables de VMware/virt-manager | No requeridos |

## Inventario de red

Además del adaptador Host-Only, el host tiene Wi-Fi y adaptadores de WSL/Hyper-V. No se modificaron. El adaptador Host-Only del laboratorio tiene la subred `192.168.56.0/24`; el servicio DHCP asigna el rango `192.168.56.101` a `192.168.56.254`.

## Hallazgo y corrección de aislamiento

Antes de la corrección, Kali tenía dos interfaces virtuales: una NAT y una Host-Only. La NAT podía proporcionar salida externa al iniciarse la VM, por lo que el laboratorio no cumplía el requisito de aislamiento. Con las VMs apagadas se cambió Kali a un único adaptador Host-Only y se deshabilitó su segundo adaptador. La comprobación posterior confirmó que no quedan adaptadores NAT ni otros adaptadores activos en Kali.

Metasploitable 2 conserva un único adaptador Host-Only. Por su configuración de red virtual, no está expuesta a Internet ni a la LAN física.

## Recursos y estado de Kali

Las dos VMs se iniciaron tras aislar la red. Metasploitable 2 llegó a su pantalla de inicio de sesión, pero Kali permaneció en el arranque durante la primera ventana de observación. Con ambas VMs encendidas solo quedaban 0.78 GiB de RAM libre en el host. Kali se apagó de forma normal.

Con autorización posterior se redujo la RAM de Kali de 4 GiB a 2 GiB, sin modificar Windows ni la red de las VMs. Kali arrancó y obtuvo la concesión DHCP `192.168.56.103`; el host respondió a cuatro pings.

El fondo negro de la consola se diagnosticó en `VBox.log`: Guest Additions rechazaba el diseño de pantalla porque el monitor virtual principal estaba deshabilitado. Se aplicó una sugerencia de vídeo de VirtualBox de 1280x800x32 con el monitor 0 habilitado. La captura posterior muestra la pantalla de inicio de sesión de Kali; la corrección fue efectiva.

La solicitud de apagado ACPI de Metasploitable 2 no cambió su estado durante la espera; permanece aislada en la red Host-Only. Apáguela desde su consola al terminar la práctica.
