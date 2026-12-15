# Configuración de red del laboratorio

## Configuración verificada

| Componente | Configuración | Verificación |
|---|---|---|
| Host Windows | Adaptador VirtualBox Host-Only con `192.168.56.1/24` | `VBoxManage list hostonlyifs` |
| DHCP VirtualBox | Rango `192.168.56.101-192.168.56.254` | `VBoxManage list dhcpservers` |
| Kali | Adaptador 1: Host-Only `VirtualBox Host-Only Ethernet Adapter`; adaptadores 2-8: deshabilitados | `VBoxManage showvminfo` posterior al cambio |
| Metasploitable 2 | Adaptador 1: Host-Only `VirtualBox Host-Only Ethernet Adapter`; adaptadores 2-8: deshabilitados | `VBoxManage showvminfo` |
| Metasploitable 2 | IP DHCP observada: `192.168.56.102` | Consulta de concesión DHCP por MAC de la VM |
| Kali | IP DHCP observada: `192.168.56.103` | Consulta de concesión DHCP por MAC de la VM |

## Aislamiento

Kali tenía inicialmente un adaptador NAT. Fue reemplazado por Host-Only y el segundo adaptador se deshabilitó. Por tanto, ninguna de las VMs tiene adaptador NAT, adaptador puente ni red externa configurada.

## Conectividad comprobada

Desde el host se enviaron cuatro solicitudes ICMP a `192.168.56.102` y otras cuatro a `192.168.56.103`; todas devolvieron `Success`. Esto prueba que las dos VMs están activas y alcanzables dentro de la subred Host-Only. No sustituye la comprobación pendiente desde Kali a Metasploitable 2.

## Comprobación manual pendiente desde Kali

Después de liberar memoria en el host y arrancar Kali, capture lo siguiente:

```text
ip -4 addr
ip route
ping -c 4 192.168.56.102
```

Registre la IP IPv4 de la interfaz Host-Only de Kali. Si `ping` falla, conserve la captura antes de cambiar cualquier configuración.
