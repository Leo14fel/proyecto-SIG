# Requisitos académicos y técnicos

Fuente académica revisada: guía de práctica proporcionada por el estudiante, de tres páginas.

## Requisitos de laboratorio

- VirtualBox como plataforma de virtualización.
- Kali Linux como sistema de evaluación, con PostgreSQL/MSFDB y `msfconsole` disponibles.
- Metasploitable 2 como único objetivo de las prácticas.
- Red virtual aislada Host-Only o Internal Network. No debe existir NAT, puente o salida a Internet durante la evaluación.
- Dirección IP de ambos invitados y conectividad básica verificadas antes de las prácticas.

## Prácticas previstas

1. VSFTPD 2.3.4 Backdoor, servicio FTP puerto 21. La guía indica como resultado esperado una shell con privilegios de root después de usar el módulo de Metasploit correspondiente.
2. Samba 3.0.20 `usermap_script`, puertos 139 y 445. La guía indica como resultado esperado una shell root después de usar el módulo de Metasploit correspondiente.

## Regla de evidencia

Los resultados esperados no son resultados obtenidos. Todo resultado real debe incluir captura sin editar, fecha, VM, comando visible y salida visible. Esta carpeta no declara exitosas las prácticas hasta que exista esa evidencia.
