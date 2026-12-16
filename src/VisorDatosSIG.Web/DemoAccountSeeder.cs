using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using VisorDatosSIG.Domain.Entities;
using VisorDatosSIG.Infrastructure.Authentication;
using VisorDatosSIG.Infrastructure.Persistence;

namespace VisorDatosSIG.Web;

internal sealed class DemoAccountSeeder(
    IServiceScopeFactory scopes,
    IConfiguration configuration,
    ILogger<DemoAccountSeeder> logger) : BackgroundService
{
    private static readonly (string Login, string Role, string PasswordKey)[] Accounts =
    [
        ("demo.admin", "Administrador", "Administrador"),
        ("demo.catastro", "Catastro", "Catastro"),
        ("demo.lectura", "Lecturador", "Lecturador"),
        ("demo.corte", "Cortador", "Cortador"),
        ("demo.reconexion", "Reconexion", "Reconexion"),
        ("demo.consulta", "Consultor", "Consultor"),
        ("cortador", WaterOperations.Cutter, "CortadorPrueba"),
        ("reconector", WaterOperations.Reconnector, "ReconectorPrueba")
    ];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        foreach (var (login, roleName, passwordKey) in Accounts)
        {
            var password = configuration[$"DemoAccounts:{passwordKey}"];
            if (string.IsNullOrWhiteSpace(password))
                continue;

            if (password.Length < 12)
            {
                logger.LogWarning("La contraseña de {Login} debe tener al menos 12 caracteres.", login);
                continue;
            }

            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<VisorDatosSigDbContext>();
                IExecutionStrategy strategy = db.Database.IsSqlServer()
                    ? new SqlServerRetryingExecutionStrategy(db, maxRetryCount: 2)
                    : db.Database.CreateExecutionStrategy();

                await strategy.ExecuteAsync(async cancellationToken =>
                {
                    db.ChangeTracker.Clear();
                    await using var transaction = await db.Database.BeginTransactionAsync(
                        IsolationLevel.Serializable, cancellationToken);

                    if (await db.Usuarios.AnyAsync(user => user.Login == login, cancellationToken))
                    {
                        logger.LogInformation("La cuenta {Login} ya existe. Se conservó su configuración.", login);
                        return;
                    }

                    var role = await db.Roles.SingleOrDefaultAsync(
                        item => item.NombreRol == roleName, cancellationToken);
                    if (role is { Estado: false })
                    {
                        logger.LogWarning("La cuenta {Login} requiere el rol activo {Role}.", login, roleName);
                        return;
                    }

                    if (role is null)
                    {
                        role = new Rol { NombreRol = roleName, Estado = true };
                        db.Roles.Add(role);
                    }

                    var (salt, hash, iterations) = SqlAuthenticationService.HashPassword(password);
                    var user = new Usuario
                    {
                        Login = login,
                        Nombre = $"Demo {roleName}",
                        PasswordHash = hash,
                        PasswordSalt = salt,
                        Iteraciones = iterations,
                        FechaRegistro = DateTime.UtcNow,
                        Activo = true
                    };
                    db.Usuarios.Add(user);
                    await db.SaveChangesAsync(cancellationToken);
                    db.UsuariosRoles.Add(new UsuarioRol { IdUsuario = user.IdUsuario, IdRol = role.IdRol });
                    await db.SaveChangesAsync(cancellationToken);
                    await transaction.CommitAsync(cancellationToken);
                    logger.LogInformation("Se creó la cuenta {Login} con el rol {Role}.", login, roleName);
                }, stoppingToken);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested &&
                error is DbException or DbUpdateException or RetryLimitExceededException or TimeoutException or InvalidOperationException)
            {
                logger.LogError(error, "No se pudo crear la cuenta de prueba {Login}.", login);
            }
        }
    }
}
