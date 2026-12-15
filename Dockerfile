FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY . .
RUN dotnet publish src/VisorDatosSIG.Web/VisorDatosSIG.Web.csproj -c Release -o /app/publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0
RUN apt-get update && apt-get install -y --no-install-recommends nginx && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/publish .
COPY deploy/railway/nginx.conf /app/nginx.conf.template
COPY --chmod=755 deploy/railway/start-web.sh /app/start-web.sh
USER $APP_UID
CMD ["/app/start-web.sh"]
