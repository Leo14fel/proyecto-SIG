# Arquitectura del laboratorio

```text
                    Host Windows 11
             VirtualBox 7.2.20r175154
                         |
       Host-Only: 192.168.56.0/24 (sin NAT/puente)
                         |
          +--------------+--------------+
          |                             |
 Kali Linux 2026.2                  Metasploitable 2
 NIC 1: Host-Only                   NIC 1: Host-Only
 IP: 192.168.56.103                 IP: 192.168.56.102
 Estado: red operativa              Estado: inició correctamente
```

La red de laboratorio no tiene NIC NAT ni adaptador puente en las VMs. El acceso Wi-Fi del host no forma parte de la topología de las VMs.
