# Resumen de resultados

## Resultados reales

- VirtualBox 7.2.20 y las dos VMs requeridas están disponibles.
- La configuración de Kali se corrigió de NAT + Host-Only a Host-Only únicamente.
- Metasploitable 2 arrancó y recibió `192.168.56.102` por DHCP en la red Host-Only.
- Kali arrancó con 2 GiB de RAM y recibió `192.168.56.103` por DHCP en la misma red.
- El host recibió cuatro respuestas ICMP desde cada VM.

## Resultados no disponibles

- Estado de PostgreSQL/MSFDB, inicio de `msfconsole`, servicios FTP/Samba vistos desde Kali y conectividad Kali a Metasploitable.
- Ejecución de VSFTPD y Samba, sesiones obtenidas y privilegios.

La ausencia de estos resultados se debe consignar como pendiente; no como fallo ni como éxito de las prácticas.
