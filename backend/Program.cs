using System.Text.Json;
using Skryble.Api.Hubs;
using Skryble.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSignalR()
    .AddJsonProtocol(opts =>
        opts.PayloadSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase);
builder.Services.AddSingleton<RoomManager>();
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.WithOrigins("http://localhost:5173")
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});

var app = builder.Build();

app.UseCors();
app.MapHub<GameHub>("/hub");

app.MapGet("/api/room/{code}", (string code, RoomManager rooms) =>
{
    var room = rooms.GetRoom(code);
    if (room == null) return Results.NotFound();
    return Results.Ok(new
    {
        code = room.Code,
        phase = room.Phase.ToString(),
        settings = room.Settings,
        players = room.Players.Select(p => new
        {
            p.Id,
            p.Name,
            p.Score,
            p.HasSubmittedWords,
            p.IsConnected
        })
    });
});

app.Run();
