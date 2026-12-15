using System.Data;
using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NetTopologySuite.IO;
using Npgsql;
using NpgsqlTypes;
using VisorDatosSIG.Domain.Entities;
using VisorDatosSIG.Infrastructure.Persistence;

// One-way copy into an empty PostgreSQL database. SQL Server is read-only.
var sourceConnection = Environment.GetEnvironmentVariable("SIG_SOURCE_SQL");
if (string.IsNullOrWhiteSpace(sourceConnection))
{
    var secretsFile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "Microsoft", "UserSecrets", "VisorDatosSIG.Web.local", "secrets.json");
    using var secrets = JsonDocument.Parse(File.ReadAllText(secretsFile));
    sourceConnection = secrets.RootElement.TryGetProperty("ConnectionStrings:DefaultConnection", out var flat)
        ? flat.GetString() : secrets.RootElement.GetProperty("ConnectionStrings").GetProperty("DefaultConnection").GetString();
}
var targetConnection = Environment.GetEnvironmentVariable("SIG_TARGET_POSTGRES");
if (string.IsNullOrWhiteSpace(targetConnection))
{
    Console.WriteLine("Conexion Neon por entrada estandar (oculta; no se guarda):");
    if (Console.IsInputRedirected) targetConnection = Console.ReadLine();
    else
    {
        var input = new StringBuilder();
        ConsoleKeyInfo key;
        while ((key = Console.ReadKey(intercept: true)).Key != ConsoleKey.Enter)
            if (key.KeyChar != '\0') input.Append(key.KeyChar);
        targetConnection = input.ToString();
    }
}
if (string.IsNullOrWhiteSpace(targetConnection)) throw new InvalidOperationException("Falta la conexion Neon.");
if (targetConnection.StartsWith("postgres", StringComparison.OrdinalIgnoreCase))
{
    var uri = new Uri(targetConnection);
    var user = uri.UserInfo.Split(':', 2);
    targetConnection = new NpgsqlConnectionStringBuilder
    {
        Host = uri.Host, Port = uri.IsDefaultPort ? 5432 : uri.Port,
        Database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/')),
        Username = Uri.UnescapeDataString(user[0]), Password = Uri.UnescapeDataString(user[1]),
        SslMode = SslMode.VerifyFull, Timeout = 30, CommandTimeout = 180, MaxPoolSize = 5
    }.ConnectionString;
}
var targetSettings = new NpgsqlConnectionStringBuilder(targetConnection);
if (targetSettings.SslMode != SslMode.VerifyFull)
    throw new InvalidOperationException("La copia requiere SSL Mode=VerifyFull.");
if (args is ["--verify-model"])
{
    var options = new DbContextOptionsBuilder<VisorDatosSigDbContext>()
        .UseNpgsql(targetConnection, provider => provider.UseNetTopologySuite()).Options;
    await using var db = new VisorDatosSigDbContext(options);
    var layers = new SqlLayerService(db);
    foreach (var layer in await layers.GetLayersAsync())
    {
        Console.WriteLine($"{layer.Key}: {layer.Count}");
        var bounds = layer.BoundingBox!;
        var features = await layers.GetFeaturesAsync(layer.Key,
            new NetTopologySuite.Geometries.Envelope(bounds[0], bounds[2], bounds[1], bounds[3]), 2);
        if (features.Count != 2 || features.Any(feature => feature.Geometry.SRID != 4326))
            throw new InvalidOperationException($"GeoJSON invalido para {layer.Key}.");
    }
    var basic = await layers.SearchAsync("codigos-fijos", "aguilar", 1, 25);
    var advanced = await layers.SearchAsync("codigos-fijos", "AGUILAR", 1, 25, "Nombre", "contiene");
    var prefix = await layers.SearchAsync("codigos-fijos", "AGUILAR", 1, 25, "Nombre", "comienza-con");
    if (basic.Total != 58 || advanced.Total != basic.Total || prefix.Total == 0)
        throw new InvalidOperationException("Las busquedas no conservan los resultados esperados.");
    if (await db.Usuarios.CountAsync(user => user.Login == "ADMIN") != 1)
        throw new InvalidOperationException("El login no conserva la comparacion de mayusculas.");
    Console.WriteLine($"Busqueda: {basic.Total} coincidencias; filtros y login sin distincion de mayusculas correctos.");
    // Verify write mappings and stale-version rejection; all test rows are rolled back.
    await using var probe = await db.Database.BeginTransactionAsync();
    var assignment = new WaterAssignment
    {
        WorkerId = await db.Usuarios.Select(user => user.IdUsuario).FirstAsync(),
        CreatedUtc = DateTime.UtcNow, StartLat = -16, StartLng = -60,
        Tasks = [new WaterTask { CodeId = await db.CodigosFijos.Select(code => code.IdCodigo).FirstAsync(), Sequence = 1 }]
    };
    db.WaterAssignments.Add(assignment);
    await db.SaveChangesAsync();
    var task = assignment.Tasks.Single();
    var version = db.Entry(task).Property<uint>("xmin");
    if (version.CurrentValue == 0) throw new InvalidOperationException("No se genero el token de concurrencia.");
    version.OriginalValue = version.CurrentValue + 1;
    task.Observation = "prueba transaccional";
    var rejected = false;
    try { await db.SaveChangesAsync(); }
    catch (DbUpdateConcurrencyException) { rejected = true; }
    await probe.RollbackAsync();
    if (!rejected) throw new InvalidOperationException("No se rechazo una version obsoleta de la tarea.");
    Console.WriteLine("Escritura de fechas, identidades y concurrencia xmin correctas. Filas de prueba revertidas.");
    return;
}
if (args is ["--configure-railway", var railwayExecutable, var serviceId])
{
    // Send the secret through stdin; it never appears in argv, logs or a file.
    var start = new ProcessStartInfo(railwayExecutable) { UseShellExecute = false, RedirectStandardInput = true };
    foreach (var argument in new[] { "variable", "set", "ConnectionStrings__DefaultConnection", "--stdin", "--service", serviceId, "--skip-deploys", "--json" })
        start.ArgumentList.Add(argument);
    using var process = Process.Start(start) ?? throw new InvalidOperationException("No se pudo iniciar Railway.");
    await process.StandardInput.WriteLineAsync(targetConnection);
    process.StandardInput.Close();
    await process.WaitForExitAsync();
    if (process.ExitCode != 0) throw new InvalidOperationException("No se pudo configurar la conexion en Railway.");
    return;
}
var dataSource = new NpgsqlDataSourceBuilder(targetConnection);
dataSource.UseNetTopologySuite();
await using var postgres = dataSource.Build();
await using var target = await postgres.OpenConnectionAsync();
await using var sql = new SqlConnection(sourceConnection);
await sql.OpenAsync();
using var sourceTransaction = sql.BeginTransaction(IsolationLevel.Serializable);
await using var transaction = await target.BeginTransactionAsync();

async Task<int> Execute(string statement)
{
    await using var command = new NpgsqlCommand(statement, target, transaction);
    return await command.ExecuteNonQueryAsync();
}
async Task<List<object[]>> Source(string statement)
{
    using var command = new SqlCommand(statement, sql, sourceTransaction) { CommandTimeout = 180 };
    using var reader = await command.ExecuteReaderAsync();
    var rows = new List<object[]>();
    while (await reader.ReadAsync())
    {
        var values = new object[reader.FieldCount];
        reader.GetValues(values);
        rows.Add(values);
    }
    return rows;
}

await using (var guard = new NpgsqlCommand("""
    SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='r'
    AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid=c.oid AND d.deptype='e')
    """, target, transaction))
    if (Convert.ToInt32(await guard.ExecuteScalarAsync()) != 0)
        throw new InvalidOperationException("El destino contiene tablas de usuario. Se cancela sin sobrescribir datos.");

await Execute("CREATE EXTENSION IF NOT EXISTS postgis");
await Execute("CREATE COLLATION IF NOT EXISTS sig_search (provider=icu, locale='und-u-ks-level1', deterministic=false)");
var metadata = await Source("""
    SELECT t.name,c.name,ty.name,c.max_length,c.precision,c.scale,c.is_nullable,c.is_identity,
      COALESCE(CONVERT(bigint,ic.last_value),0),COALESCE(dc.definition,'')
    FROM sys.tables t JOIN sys.schemas s ON s.schema_id=t.schema_id
    JOIN sys.columns c ON c.object_id=t.object_id JOIN sys.types ty ON ty.user_type_id=c.user_type_id
    LEFT JOIN sys.identity_columns ic ON ic.object_id=c.object_id AND ic.column_id=c.column_id
    LEFT JOIN sys.default_constraints dc ON dc.object_id=c.default_object_id
    WHERE s.name='dbo' AND t.is_ms_shipped=0 ORDER BY t.name,c.column_id
    """);
var columns = metadata.Select(r => new Column((string)r[0], (string)r[1], (string)r[2],
    Convert.ToInt32(r[3]), Convert.ToInt32(r[4]), Convert.ToInt32(r[5]), (bool)r[6], (bool)r[7], (long)r[8], (string)r[9])).ToList();
var tables = columns.GroupBy(c => c.Table).ToArray();
if (tables.Length == 0) throw new InvalidOperationException("El origen no contiene tablas dbo.");
var wkb = new WKBReader();
var counts = new Dictionary<string, long>();
foreach (var table in tables)
{
    var tableColumns = table.ToArray();
    await Execute($"CREATE TABLE public.{Q(table.Key)} ({string.Join(',', tableColumns.Select(c => c.Definition))})");
    var geometryColumns = tableColumns.Where(c => c.Type == "geometry").ToArray();
    var select = string.Join(',', tableColumns.Select(c => c.Type == "geometry"
        ? $"{S(c.Name)}.STAsBinary() AS {S(c.Name)}" : S(c.Name))
        .Concat(geometryColumns.Select(c => $"{S(c.Name)}.STSrid AS {S("__srid_" + c.Name)}")));
    var primaryKeys = await Source($"""
        SELECT c.name FROM sys.indexes i JOIN sys.index_columns ic ON ic.object_id=i.object_id AND ic.index_id=i.index_id
        JOIN sys.columns c ON c.object_id=ic.object_id AND c.column_id=ic.column_id
        WHERE i.object_id=OBJECT_ID(N'dbo.{table.Key.Replace("'", "''")}') AND i.is_primary_key=1 ORDER BY ic.key_ordinal
        """);
    var order = primaryKeys.Count == 0 ? "" : " ORDER BY " + string.Join(',', primaryKeys.Select(r => S((string)r[0])));
    using var readCommand = new SqlCommand($"SELECT {select} FROM dbo.{S(table.Key)}{order}", sql, sourceTransaction) { CommandTimeout = 180 };
    using var reader = await readCommand.ExecuteReaderAsync();
    using var sourceHash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
    var sourceColumnHashes = tableColumns.Select(_ => IncrementalHash.CreateHash(HashAlgorithmName.SHA256)).ToArray();
    long count = 0;
    await using (var writer = await target.BeginBinaryImportAsync($"COPY public.{Q(table.Key)} ({string.Join(',', tableColumns.Select(c => Q(c.Name)))}) FROM STDIN (FORMAT BINARY)"))
    {
        while (await reader.ReadAsync())
        {
            await writer.StartRowAsync();
            for (var i = 0; i < tableColumns.Length; i++)
            {
                var value = reader.GetValue(i);
                Append(sourceHash, value);
                Append(sourceColumnHashes[i], value);
                if (value is DBNull) { await writer.WriteNullAsync(); continue; }
                var column = tableColumns[i];
                if (column.Type == "geometry")
                {
                    var geometry = wkb.Read((byte[])value);
                    geometry.SRID = reader.GetInt32(tableColumns.Length + Array.IndexOf(geometryColumns, column));
                    await writer.WriteAsync(geometry, NpgsqlDbType.Geometry);
                }
                else
                {
                    if (value is DateTime date) value = DateTime.SpecifyKind(date, DateTimeKind.Utc);
                    if (column.Type == "tinyint") value = Convert.ToInt16(value);
                    await writer.WriteAsync(value, column.PostgresType);
                }
            }
            count++;
        }
        await writer.CompleteAsync();
    }
    await reader.DisposeAsync();
    foreach (var identity in tableColumns.Where(c => c.Identity))
    {
        await using var sequence = new NpgsqlCommand($"""
            SELECT setval(pg_get_serial_sequence(@table,@column),
              GREATEST(COALESCE((SELECT MAX({Q(identity.Name)}) FROM public.{Q(table.Key)}),0),@last,1),
              GREATEST(COALESCE((SELECT MAX({Q(identity.Name)}) FROM public.{Q(table.Key)}),0),@last)>0)
            """, target, transaction);
        sequence.Parameters.AddWithValue("table", "public." + Q(table.Key));
        sequence.Parameters.AddWithValue("column", identity.Name);
        sequence.Parameters.AddWithValue("last", identity.LastIdentity);
        await sequence.ExecuteScalarAsync();
    }
    if (primaryKeys.Count > 0)
        await Execute($"ALTER TABLE public.{Q(table.Key)} ADD PRIMARY KEY ({string.Join(',', primaryKeys.Select(r => Q((string)r[0])))})");
    await using var check = new NpgsqlCommand($"SELECT {string.Join(',', tableColumns.Select(c => c.Type == "geometry" ? $"ST_AsBinary({Q(c.Name)})" : Q(c.Name)))} FROM public.{Q(table.Key)}" +
        (primaryKeys.Count == 0 ? "" : " ORDER BY " + string.Join(',', primaryKeys.Select(r => Q((string)r[0])))), target, transaction);
    await using var copied = await check.ExecuteReaderAsync();
    using var destinationHash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
    var destinationColumnHashes = tableColumns.Select(_ => IncrementalHash.CreateHash(HashAlgorithmName.SHA256)).ToArray();
    long destinationCount = 0;
    while (await copied.ReadAsync())
    {
        for (var i = 0; i < tableColumns.Length; i++)
        {
            Append(destinationHash, copied.GetValue(i));
            Append(destinationColumnHashes[i], copied.GetValue(i));
        }
        destinationCount++;
    }
    var differences = tableColumns.Where((_, i) => !sourceColumnHashes[i].GetHashAndReset().SequenceEqual(destinationColumnHashes[i].GetHashAndReset())).Select(c => c.Name).ToArray();
    foreach (var hash in sourceColumnHashes.Concat(destinationColumnHashes)) hash.Dispose();
    if (count != destinationCount || !sourceHash.GetHashAndReset().SequenceEqual(destinationHash.GetHashAndReset()))
        throw new InvalidOperationException($"La verificacion fallo para {table.Key} ({string.Join(',', differences)}); se revierte la copia.");
    counts[table.Key] = count;
    Console.WriteLine($"{table.Key}: {count} filas; SHA256 coincide.");
}

var indexes = await Source("""
    SELECT t.name,i.name,i.is_unique,i.type,i.filter_definition,c.name,ic.key_ordinal
    FROM sys.indexes i JOIN sys.tables t ON t.object_id=i.object_id JOIN sys.schemas s ON s.schema_id=t.schema_id
    JOIN sys.index_columns ic ON ic.object_id=i.object_id AND ic.index_id=i.index_id
    JOIN sys.columns c ON c.object_id=ic.object_id AND c.column_id=ic.column_id
    WHERE s.name='dbo' AND i.is_primary_key=0 AND i.is_hypothetical=0 AND ic.is_included_column=0
    ORDER BY t.name,i.name,ic.key_ordinal
    """);
foreach (var index in indexes.GroupBy(r => (Table: (string)r[0], Name: (string)r[1])))
{
    var first = index.First();
    var spatial = Convert.ToInt32(first[3]) == 4;
    var filter = first[4] is string expression ? " WHERE " + PgExpression(expression) : "";
    await Execute($"CREATE {((bool)first[2] ? "UNIQUE " : "")}INDEX {Q(index.Key.Name)} ON public.{Q(index.Key.Table)} {(spatial ? "USING gist" : "")} ({string.Join(',', index.Select(r => Q((string)r[5])))}){filter}");
}
var foreignKeys = await Source("""
    SELECT fk.name,pt.name,pc.name,rt.name,rc.name,fk.delete_referential_action_desc,fk.update_referential_action_desc
    FROM sys.foreign_keys fk JOIN sys.foreign_key_columns fc ON fc.constraint_object_id=fk.object_id
    JOIN sys.tables pt ON pt.object_id=fc.parent_object_id JOIN sys.schemas ps ON ps.schema_id=pt.schema_id
    JOIN sys.columns pc ON pc.object_id=pt.object_id AND pc.column_id=fc.parent_column_id
    JOIN sys.tables rt ON rt.object_id=fc.referenced_object_id
    JOIN sys.columns rc ON rc.object_id=rt.object_id AND rc.column_id=fc.referenced_column_id
    WHERE ps.name='dbo' ORDER BY fk.name,fc.constraint_column_id
    """);
foreach (var key in foreignKeys.GroupBy(r => (string)r[0]))
{
    var first = key.First();
    await Execute($"ALTER TABLE public.{Q((string)first[1])} ADD CONSTRAINT {Q(key.Key)} FOREIGN KEY ({string.Join(',', key.Select(r => Q((string)r[2])))}) REFERENCES public.{Q((string)first[3])} ({string.Join(',', key.Select(r => Q((string)r[4])))}) ON DELETE {((string)first[5]).Replace('_', ' ')} ON UPDATE {((string)first[6]).Replace('_', ' ')}");
}
var checks = await Source("SELECT t.name,c.name,c.definition FROM sys.check_constraints c JOIN sys.tables t ON t.object_id=c.parent_object_id JOIN sys.schemas s ON s.schema_id=t.schema_id WHERE s.name='dbo'");
foreach (var constraint in checks)
    await Execute($"ALTER TABLE public.{Q((string)constraint[0])} ADD CONSTRAINT {Q((string)constraint[1])} CHECK ({PgExpression((string)constraint[2])})");
await transaction.CommitAsync();
sourceTransaction.Commit();
Console.WriteLine("Copia confirmada. Origen SQL sin modificaciones; credenciales no guardadas.");
Console.WriteLine(JsonSerializer.Serialize(counts));

static string Q(string name) => '"' + name.Replace("\"", "\"\"") + '"';
static string S(string name) => '[' + name.Replace("]", "]]") + ']';
static string PgExpression(string expression) => Regex.Replace(expression, @"\[([^\]]+)\]", match => Q(match.Groups[1].Value));
static void Append(IncrementalHash hash, object value)
{
    var text = value switch
    {
        DBNull => "N",
        byte[] bytes => "B" + Convert.ToHexString(bytes),
        // PostgreSQL stores microseconds; datetime2 also permits fractions of a microsecond.
        DateTime date => "D" + (date.Ticks / 10).ToString(CultureInfo.InvariantCulture),
        bool flag => flag ? "T" : "F",
        string content => "S" + content,
        _ => "V" + Convert.ToString(value, CultureInfo.InvariantCulture)
    };
    var encoded = Encoding.UTF8.GetBytes(text);
    hash.AppendData(BitConverter.GetBytes(encoded.Length));
    hash.AppendData(encoded);
}

sealed record Column(string Table, string Name, string Type, int Length, int Precision, int Scale,
    bool Nullable, bool Identity, long LastIdentity, string Default)
{
    public NpgsqlDbType PostgresType => Type switch
    {
        "int" => NpgsqlDbType.Integer, "bigint" => NpgsqlDbType.Bigint,
        "smallint" or "tinyint" => NpgsqlDbType.Smallint, "bit" => NpgsqlDbType.Boolean,
        "float" => NpgsqlDbType.Double, "real" => NpgsqlDbType.Real,
        "decimal" or "numeric" or "money" => NpgsqlDbType.Numeric,
        "datetime" or "datetime2" => NpgsqlDbType.TimestampTz,
        "binary" or "varbinary" or "timestamp" => NpgsqlDbType.Bytea,
        "geometry" => NpgsqlDbType.Geometry, "uniqueidentifier" => NpgsqlDbType.Uuid,
        "nvarchar" or "varchar" or "nchar" or "char" => NpgsqlDbType.Varchar,
        _ => throw new InvalidOperationException($"Tipo SQL no admitido: {Table}.{Name} ({Type}).")
    };
    public string Definition
    {
        get
        {
            var type = PostgresType switch
            {
                NpgsqlDbType.Integer => "integer", NpgsqlDbType.Bigint => "bigint", NpgsqlDbType.Smallint => "smallint",
                NpgsqlDbType.Boolean => "boolean", NpgsqlDbType.Double => "double precision", NpgsqlDbType.Real => "real",
                NpgsqlDbType.Numeric => $"numeric({Precision},{Scale})", NpgsqlDbType.TimestampTz => "timestamp with time zone",
                NpgsqlDbType.Bytea => "bytea", NpgsqlDbType.Geometry => "geometry", NpgsqlDbType.Uuid => "uuid",
                _ => (Length < 0 ? "text" : $"varchar({(Type.StartsWith('n') ? Length / 2 : Length)})") + " COLLATE sig_search"
            };
            var defaultSql = "";
            if (Type == "timestamp") defaultSql = " DEFAULT ''::bytea";
            else if (Identity) defaultSql = " GENERATED BY DEFAULT AS IDENTITY";
            else if (Default.Contains("sysdatetime", StringComparison.OrdinalIgnoreCase) || Default.Contains("sysutcdatetime", StringComparison.OrdinalIgnoreCase))
                defaultSql = " DEFAULT CURRENT_TIMESTAMP";
            else if (decimal.TryParse(Default.Trim('(', ')', ' '), NumberStyles.Number, CultureInfo.InvariantCulture, out var number))
                defaultSql = " DEFAULT " + (Type == "bit" ? (number == 0 ? "false" : "true") : number.ToString(CultureInfo.InvariantCulture));
            return '"' + Name.Replace("\"", "\"\"") + '"' + " " + type + defaultSql + (Nullable ? "" : " NOT NULL");
        }
    }
}
