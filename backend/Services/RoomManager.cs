using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;
using Skryble.Api.Hubs;
using Skryble.Api.Models;

namespace Skryble.Api.Services;

public class RoomManager
{
    private readonly ConcurrentDictionary<string, Room> _rooms = new();
    private readonly ConcurrentDictionary<string, string> _connectionToRoom = new();
    private readonly IHubContext<GameHub> _hubContext;
    private readonly ILogger<RoomManager> _log;

    public RoomManager(IHubContext<GameHub> hubContext, ILogger<RoomManager> log)
    {
        _hubContext = hubContext;
        _log = log;
    }

    public Room? GetRoom(string code) =>
        _rooms.TryGetValue(code.ToUpper(), out var room) ? room : null;

    public (Room room, Player player) CreateRoom(string connectionId, string displayName)
    {
        var code = GenerateCode();
        var player = new Player { Id = connectionId, Name = displayName };
        var room = new Room { Code = code, HostId = connectionId };
        room.Players.Add(player);
        _rooms[code] = room;
        _connectionToRoom[connectionId] = code;
        _log.LogInformation("Room {Code} created by {Name} ({Id})", code, displayName, connectionId);
        return (room, player);
    }

    public (Room? room, Player? player, string? error) JoinRoom(string connectionId, string roomCode, string displayName)
    {
        var room = GetRoom(roomCode);
        if (room == null) return (null, null, "Room not found.");

        lock (room.Lock)
        {
            if (room.Phase == GamePhase.InProgress)
                return (null, null, "Game already in progress.");

            if (room.Players.Any(p => p.Name.Equals(displayName, StringComparison.OrdinalIgnoreCase)))
                return (null, null, "Name already taken in this room.");

            var player = new Player { Id = connectionId, Name = displayName };
            room.Players.Add(player);
            _connectionToRoom[connectionId] = room.Code;
            _log.LogInformation("{Name} joined room {Code} ({Count} players)", displayName, room.Code, room.Players.Count);
            return (room, player, null);
        }
    }

    public (Room? room, string? error) SubmitWords(string connectionId, List<string> words)
    {
        if (!_connectionToRoom.TryGetValue(connectionId, out var code)) return (null, "Not in a room.");
        var room = GetRoom(code);
        if (room == null) return (null, "Room not found.");

        lock (room.Lock)
        {
            var player = room.Players.FirstOrDefault(p => p.Id == connectionId);
            if (player == null) return (null, "Player not found.");
            if (room.Phase != GamePhase.Lobby) return (null, "Game already started.");

            var expected = room.Settings.WordsPerPlayer;
            var trimmed = words.Select(w => w.Trim()).Where(w => w.Length > 0).ToList();
            if (trimmed.Count != expected) return (null, $"Submit exactly {expected} words.");

            player.SubmittedWords = trimmed;
            player.HasSubmittedWords = true;

            foreach (var w in trimmed)
                room.WordPool.Add((w, connectionId));

            return (room, null);
        }
    }

    public (Room? room, string? error) UpdateSettings(string connectionId, GameSettings settings)
    {
        if (!_connectionToRoom.TryGetValue(connectionId, out var code)) return (null, "Not in a room.");
        var room = GetRoom(code);
        if (room == null) return (null, "Room not found.");

        lock (room.Lock)
        {
            if (room.HostId != connectionId) return (null, "Only the host can change settings.");
            if (room.Phase != GamePhase.Lobby) return (null, "Cannot change settings mid-game.");

            settings.Rounds = Math.Clamp(settings.Rounds, 1, 10);
            settings.TurnDuration = Math.Clamp(settings.TurnDuration, 20, 180);
            settings.WordsPerPlayer = Math.Clamp(settings.WordsPerPlayer, 1, 5);
            room.Settings = settings;

            // Reset submitted words if WordsPerPlayer changed
            foreach (var p in room.Players)
            {
                p.HasSubmittedWords = false;
                p.SubmittedWords.Clear();
            }
            room.WordPool.Clear();

            return (room, null);
        }
    }

    public async Task<(bool success, string? error)> StartGameAsync(string connectionId)
    {
        if (!_connectionToRoom.TryGetValue(connectionId, out var code)) return (false, "Not in a room.");
        var room = GetRoom(code);
        if (room == null) return (false, "Room not found.");

        List<string> shuffledOrder;
        lock (room.Lock)
        {
            if (room.HostId != connectionId) return (false, "Only the host can start the game.");
            if (room.Phase != GamePhase.Lobby) return (false, "Game already started.");

            var connected = room.Players.Where(p => p.IsConnected).ToList();
            if (connected.Count < 2) return (false, "Need at least 2 players.");
            if (connected.Any(p => !p.HasSubmittedWords)) return (false, "All players must submit words first.");

            room.Phase = GamePhase.InProgress;
            room.TurnOrderIndex = 0;

            shuffledOrder = connected.Select(p => p.Id).OrderBy(_ => Random.Shared.Next()).ToList();
            room.TurnOrder = shuffledOrder;
        }

        _log.LogInformation("Game started in room {Code} with {Count} players, {Rounds} rounds",
            code, shuffledOrder.Count, room.Settings.Rounds);

        await _hubContext.Clients.Group(code).SendAsync("GameStarted", new
        {
            totalRounds = room.Settings.Rounds,
            turnDuration = room.Settings.TurnDuration
        });

        await Task.Delay(3000);
        await StartTurnAsync(room);
        return (true, null);
    }

    public async Task<string?> ProcessGuessAsync(string connectionId, string guess)
    {
        if (!_connectionToRoom.TryGetValue(connectionId, out var code)) return "Not in a room.";
        var room = GetRoom(code);
        if (room == null) return "Room not found.";

        string? playerName = null;
        bool correct = false;
        bool ownWord = false;
        int points = 0;
        string word = "";
        bool allGuessed = false;

        lock (room.Lock)
        {
            if (room.Phase != GamePhase.InProgress || room.CurrentTurn == null)
                return null;

            var player = room.Players.FirstOrDefault(p => p.Id == connectionId);
            if (player == null) return null;
            if (player.Id == room.CurrentTurn.DrawerId) return null;
            if (player.HasGuessedCorrectly) return null;

            playerName = player.Name;
            word = room.CurrentTurn.Word;

            correct = guess.Trim().Equals(word, StringComparison.OrdinalIgnoreCase);
            if (!correct) return null; // handled as chat by hub

            player.HasGuessedCorrectly = true;
            ownWord = room.CurrentTurn.WordOwnerId == connectionId;

            var elapsed = (DateTime.UtcNow - room.CurrentTurn.StartedAt).TotalSeconds;
            var basePoints = (int)Math.Floor(50 + (1.0 - elapsed / room.Settings.TurnDuration) * 50);
            basePoints = Math.Clamp(basePoints, 50, 100);
            points = ownWord ? basePoints / 2 : basePoints;

            player.Score += points;

            var drawer = room.Players.FirstOrDefault(p => p.Id == room.CurrentTurn.DrawerId);
            if (drawer != null) drawer.Score += 10;

            var activeGuessers = room.Players
                .Where(p => p.Id != room.CurrentTurn.DrawerId && p.IsConnected)
                .ToList();
            allGuessed = activeGuessers.All(p => p.HasGuessedCorrectly);
        }

        _log.LogInformation("{Name} guessed correctly in room {Code} (+{Points} pts{OwnWord})",
            playerName, code, points, ownWord ? ", own word!" : "");

        await _hubContext.Clients.Group(code).SendAsync("GuessResult", new
        {
            playerId = connectionId,
            playerName,
            correct = true,
            ownWord,
            points
        });

        if (allGuessed)
            await EndTurnAsync(room);

        return null;
    }

    public async Task HandleDisconnectAsync(string connectionId)
    {
        if (!_connectionToRoom.TryGetValue(connectionId, out var code)) return;
        var room = GetRoom(code);
        if (room == null) return;

        string? playerName = null;
        bool wasDrawer = false;
        bool allGuessed = false;

        lock (room.Lock)
        {
            var player = room.Players.FirstOrDefault(p => p.Id == connectionId);
            if (player == null) return;

            player.IsConnected = false;
            playerName = player.Name;

            if (room.Phase == GamePhase.InProgress && room.CurrentTurn != null)
            {
                wasDrawer = room.CurrentTurn.DrawerId == connectionId;

                if (!wasDrawer)
                {
                    var activeGuessers = room.Players
                        .Where(p => p.Id != room.CurrentTurn.DrawerId && p.IsConnected)
                        .ToList();
                    allGuessed = activeGuessers.Count > 0 && activeGuessers.All(p => p.HasGuessedCorrectly);
                }
            }

            // Clean up empty rooms
            if (room.Players.All(p => !p.IsConnected))
            {
                room.TurnCts?.Cancel();
                _rooms.TryRemove(code, out _);
            }
        }

        if (playerName != null)
        {
            _log.LogInformation("{Name} disconnected from room {Code} (wasDrawer={WasDrawer})", playerName, code, wasDrawer);
            await _hubContext.Clients.Group(code).SendAsync("PlayerLeft", new { playerId = connectionId, playerName });
        }

        if (wasDrawer)
            await EndTurnAsync(room);
        else if (allGuessed)
            await EndTurnAsync(room);

        _connectionToRoom.TryRemove(connectionId, out _);
    }

    public (string? roomCode, bool isHost) GetConnectionInfo(string connectionId)
    {
        _connectionToRoom.TryGetValue(connectionId, out var code);
        if (code == null) return (null, false);
        var room = GetRoom(code);
        return (code, room?.HostId == connectionId);
    }

    public async Task PlayAgainAsync(string connectionId)
    {
        if (!_connectionToRoom.TryGetValue(connectionId, out var code)) return;
        var room = GetRoom(code);
        if (room == null) return;

        lock (room.Lock)
        {
            if (room.HostId != connectionId) return;

            room.Phase = GamePhase.Lobby;
            room.TurnOrder.Clear();
            room.TurnOrderIndex = 0;
            room.WordPool.Clear();
            room.UsedWords.Clear();
            room.CurrentTurn = null;
            room.TurnCts?.Cancel();
            room.TurnCts = null;

            foreach (var p in room.Players.Where(p => p.IsConnected))
            {
                p.Score = 0;
                p.HasSubmittedWords = false;
                p.SubmittedWords.Clear();
                p.HasGuessedCorrectly = false;
            }

            room.Players.RemoveAll(p => !p.IsConnected);
        }

        await _hubContext.Clients.Group(code).SendAsync("LobbyReset", new { settings = room.Settings });
    }

    private async Task StartTurnAsync(Room room)
    {
        string drawerId;
        string drawerName;
        string word;
        string wordOwnerId;
        string hint;
        int round;
        int turnIndex;
        CancellationTokenSource cts;

        lock (room.Lock)
        {
            if (room.Phase != GamePhase.InProgress) return;

            var playerCount = room.TurnOrder.Count;
            turnIndex = room.TurnOrderIndex % playerCount;
            round = room.TurnOrderIndex / playerCount + 1;

            if (round > room.Settings.Rounds)
            {
                room.Phase = GamePhase.Ended;
                return;
            }

            drawerId = room.TurnOrder[turnIndex];

            var drawer = room.Players.FirstOrDefault(p => p.Id == drawerId);
            if (drawer == null || !drawer.IsConnected)
            {
                room.TurnOrderIndex++;
                var skipTask = StartTurnAsync(room);
                return;
            }

            drawerName = drawer.Name;

            var available = room.WordPool
                .Where(w => w.OwnerId != drawerId && !room.UsedWords.Contains(w.Word))
                .ToList();

            if (available.Count == 0)
                available = room.WordPool
                    .Where(w => !room.UsedWords.Contains(w.Word))
                    .ToList();

            if (available.Count == 0)
            {
                room.UsedWords.Clear();
                available = room.WordPool.ToList();
            }

            var pick = available[Random.Shared.Next(available.Count)];
            word = pick.Word;
            wordOwnerId = pick.OwnerId;
            room.UsedWords.Add(word);

            hint = BuildHint(word, []);

            foreach (var p in room.Players)
                p.HasGuessedCorrectly = false;

            cts = new CancellationTokenSource();
            room.TurnCts = cts;
            room.CurrentTurn = new TurnState
            {
                DrawerId = drawerId,
                DrawerName = drawerName,
                Word = word,
                WordOwnerId = wordOwnerId,
                Hint = hint,
                StartedAt = DateTime.UtcNow,
                Round = round,
                TurnIndex = turnIndex,
            };
        }

        _log.LogInformation("Turn started: room={Code} round={Round} drawer={Drawer} word={Word}",
            room.Code, round, drawerName, word);

        await _hubContext.Clients.Group(room.Code).SendAsync("TurnStarted", new
        {
            drawerId,
            drawerName,
            round,
            turnIndex,
            hint,
            turnDuration = room.Settings.TurnDuration,
            totalRounds = room.Settings.Rounds
        });

        await _hubContext.Clients.Client(drawerId).SendAsync("DrawerWord", new { word });

        _ = RunTurnTimerAsync(room, word, cts.Token);
    }

    private async Task RunTurnTimerAsync(Room room, string word, CancellationToken ct)
    {
        var turnDuration = room.Settings.TurnDuration;
        var revealInterval = 20;
        var maxReveals = Math.Max(0, turnDuration / revealInterval - 1);

        var wordChars = word.ToCharArray();
        var nonSpaceCount = wordChars.Count(c => c != ' ');
        // Always leave at least one letter unrevealed so the word isn't given away
        var cappedReveals = Math.Min(maxReveals, Math.Max(0, nonSpaceCount - 1));
        var revealable = Enumerable.Range(0, wordChars.Length)
            .Where(i => wordChars[i] != ' ')
            .OrderBy(_ => Random.Shared.Next())
            .Take(cappedReveals)
            .ToList();

        try
        {
            for (int i = 0; i < revealable.Count; i++)
            {
                await Task.Delay(revealInterval * 1000, ct);

                string hint;
                lock (room.Lock)
                {
                    if (room.CurrentTurn == null) return;
                    room.CurrentTurn.RevealedIndices.Add(revealable[i]);
                    hint = BuildHint(room.CurrentTurn.Word, room.CurrentTurn.RevealedIndices);
                    room.CurrentTurn.Hint = hint;
                }

                await _hubContext.Clients.Group(room.Code).SendAsync("HintRevealed", new { hint }, ct);
            }

            var elapsed = revealable.Count * revealInterval;
            var remaining = turnDuration - elapsed;
            if (remaining > 0)
                await Task.Delay(remaining * 1000, ct);

            if (!ct.IsCancellationRequested)
                await EndTurnAsync(room);
        }
        catch (OperationCanceledException) { }
    }

    private async Task EndTurnAsync(Room room)
    {
        string word;
        bool gameOver;
        object scores;

        lock (room.Lock)
        {
            if (room.CurrentTurn == null) return;

            word = room.CurrentTurn.Word;
            room.TurnCts?.Cancel();
            room.TurnCts = null;
            room.CurrentTurn = null;

            room.TurnOrderIndex++;
            var playerCount = room.TurnOrder.Count;
            var round = room.TurnOrderIndex / playerCount + 1;
            gameOver = round > room.Settings.Rounds;

            if (gameOver) room.Phase = GamePhase.Ended;

            scores = room.Players.Select(p => new { playerId = p.Id, playerName = p.Name, score = p.Score });
        }

        _log.LogInformation("Turn ended: room={Code} word={Word} gameOver={GameOver}", room.Code, word, gameOver);

        await _hubContext.Clients.Group(room.Code).SendAsync("TurnEnded", new { word, scores });

        if (gameOver)
        {
            _log.LogInformation("Game ended in room {Code}", room.Code);
            var leaderboard = room.Players
                .OrderByDescending(p => p.Score)
                .Select((p, i) => new { rank = i + 1, playerId = p.Id, playerName = p.Name, score = p.Score });

            await _hubContext.Clients.Group(room.Code).SendAsync("GameEnded", new { leaderboard });
        }
        else
        {
            await Task.Delay(4000);
            await StartTurnAsync(room);
        }
    }

    private static string BuildHint(string word, List<int> revealed)
    {
        return string.Join(" ", word.Select((c, i) =>
            c == ' ' ? " " : revealed.Contains(i) ? c.ToString() : "_"));
    }

    private string GenerateCode()
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        string code;
        do
        {
            code = new string(Enumerable.Range(0, 6).Select(_ => chars[Random.Shared.Next(chars.Length)]).ToArray());
        } while (_rooms.ContainsKey(code));
        return code;
    }
}
