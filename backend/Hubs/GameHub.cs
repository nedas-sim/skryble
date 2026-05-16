using Microsoft.AspNetCore.SignalR;
using Skryble.Api.Models;
using Skryble.Api.Services;

namespace Skryble.Api.Hubs;

public class GameHub : Hub
{
    private readonly RoomManager _rooms;
    private readonly ILogger<GameHub> _log;

    public GameHub(RoomManager rooms, ILogger<GameHub> log)
    {
        _rooms = rooms;
        _log = log;
    }

    public async Task CreateRoom(string displayName)
    {
        if (string.IsNullOrWhiteSpace(displayName))
        {
            await Clients.Caller.SendAsync("Error", "Display name is required.");
            return;
        }

        var (room, player) = _rooms.CreateRoom(Context.ConnectionId, displayName.Trim());
        await Groups.AddToGroupAsync(Context.ConnectionId, room.Code);
        _log.LogInformation("Connection {Id} created room {Code}", Context.ConnectionId, room.Code);

        await Clients.Caller.SendAsync("RoomCreated", new
        {
            roomCode = room.Code,
            playerId = player.Id,
            playerName = player.Name,
            isHost = true,
            settings = room.Settings,
            players = room.Players.Select(p => new { p.Id, p.Name, p.Score, p.HasSubmittedWords, p.IsConnected })
        });
    }

    public async Task JoinRoom(string roomCode, string displayName)
    {
        if (string.IsNullOrWhiteSpace(displayName) || string.IsNullOrWhiteSpace(roomCode))
        {
            await Clients.Caller.SendAsync("Error", "Room code and display name are required.");
            return;
        }

        var (room, player, error) = _rooms.JoinRoom(Context.ConnectionId, roomCode.Trim().ToUpper(), displayName.Trim());
        if (error != null)
        {
            await Clients.Caller.SendAsync("Error", error);
            return;
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, room!.Code);
        _log.LogInformation("Connection {Id} ({Name}) joined room {Code}", Context.ConnectionId, player!.Name, room.Code);

        await Clients.Caller.SendAsync("RoomJoined", new
        {
            roomCode = room.Code,
            playerId = player!.Id,
            playerName = player.Name,
            isHost = false,
            settings = room.Settings,
            players = room.Players.Select(p => new { p.Id, p.Name, p.Score, p.HasSubmittedWords, p.IsConnected })
        });

        await Clients.OthersInGroup(room.Code).SendAsync("PlayerJoined", new
        {
            playerId = player.Id,
            playerName = player.Name
        });
    }

    public async Task SubmitWords(List<string> words)
    {
        var (room, error) = _rooms.SubmitWords(Context.ConnectionId, words);
        if (error != null)
        {
            await Clients.Caller.SendAsync("Error", error);
            return;
        }

        await Clients.Group(room!.Code).SendAsync("WordsSubmitted", new
        {
            playerId = Context.ConnectionId,
            allSubmitted = room.Players.Where(p => p.IsConnected).All(p => p.HasSubmittedWords)
        });
    }

    public async Task UpdateSettings(GameSettings settings)
    {
        var (room, error) = _rooms.UpdateSettings(Context.ConnectionId, settings);
        if (error != null)
        {
            await Clients.Caller.SendAsync("Error", error);
            return;
        }

        await Clients.Group(room!.Code).SendAsync("SettingsUpdated", new
        {
            settings = room.Settings,
            players = room.Players.Select(p => new { p.Id, p.Name, p.Score, p.HasSubmittedWords, p.IsConnected })
        });
    }

    public async Task StartGame()
    {
        var (success, error) = await _rooms.StartGameAsync(Context.ConnectionId);
        if (!success)
            await Clients.Caller.SendAsync("Error", error);
    }

    public async Task SubmitGuess(string guess)
    {
        if (string.IsNullOrWhiteSpace(guess)) return;

        var (roomCode, _) = _rooms.GetConnectionInfo(Context.ConnectionId);
        if (roomCode == null) return;

        var room = _rooms.GetRoom(roomCode);
        if (room == null) return;

        var player = room.Players.FirstOrDefault(p => p.Id == Context.ConnectionId);
        if (player == null || room.CurrentTurn?.DrawerId == Context.ConnectionId || player.HasGuessedCorrectly)
            return;

        var word = room.CurrentTurn?.Word;
        var isCorrect = word != null && guess.Trim().Equals(word, StringComparison.OrdinalIgnoreCase);

        if (isCorrect)
        {
            await _rooms.ProcessGuessAsync(Context.ConnectionId, guess);
        }
        else
        {
            _log.LogInformation("{Name} guessed wrong in room {Code}: \"{Guess}\"",
                player.Name, roomCode, guess);
            await Clients.Group(roomCode).SendAsync("ChatMessage", new
            {
                playerId = Context.ConnectionId,
                playerName = player.Name,
                message = guess,
                isGuess = true
            });
        }
    }

    public async Task SendChatMessage(string message)
    {
        if (string.IsNullOrWhiteSpace(message)) return;

        var (roomCode, _) = _rooms.GetConnectionInfo(Context.ConnectionId);
        if (roomCode == null) return;

        var room = _rooms.GetRoom(roomCode);
        var player = room?.Players.FirstOrDefault(p => p.Id == Context.ConnectionId);
        if (player == null) return;

        await Clients.Group(roomCode).SendAsync("ChatMessage", new
        {
            playerId = Context.ConnectionId,
            playerName = player.Name,
            message = message.Trim(),
            isGuess = false
        });
    }

    public async Task DrawStroke(object stroke)
    {
        var (roomCode, _) = _rooms.GetConnectionInfo(Context.ConnectionId);
        if (roomCode == null) return;

        var room = _rooms.GetRoom(roomCode);
        if (room?.CurrentTurn?.DrawerId != Context.ConnectionId) return;

        await Clients.OthersInGroup(roomCode).SendAsync("StrokeReceived", stroke);
    }

    public async Task FillCanvas(float x, float y, string color)
    {
        var (roomCode, _) = _rooms.GetConnectionInfo(Context.ConnectionId);
        if (roomCode == null) return;

        var room = _rooms.GetRoom(roomCode);
        if (room?.CurrentTurn?.DrawerId != Context.ConnectionId) return;

        await Clients.OthersInGroup(roomCode).SendAsync("FillReceived", new { x, y, color });
    }

    public async Task ClearCanvas()
    {
        var (roomCode, _) = _rooms.GetConnectionInfo(Context.ConnectionId);
        if (roomCode == null) return;

        var room = _rooms.GetRoom(roomCode);
        if (room?.CurrentTurn?.DrawerId != Context.ConnectionId) return;

        await Clients.OthersInGroup(roomCode).SendAsync("CanvasCleared");
    }

    public async Task PlayAgain()
    {
        _log.LogInformation("PlayAgain requested by {Id}", Context.ConnectionId);
        await _rooms.PlayAgainAsync(Context.ConnectionId);
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        if (exception != null)
            _log.LogWarning(exception, "Connection {Id} disconnected with error", Context.ConnectionId);
        else
            _log.LogInformation("Connection {Id} disconnected", Context.ConnectionId);
        await _rooms.HandleDisconnectAsync(Context.ConnectionId);
        await base.OnDisconnectedAsync(exception);
    }
}
