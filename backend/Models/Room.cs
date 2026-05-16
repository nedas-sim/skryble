namespace Skryble.Api.Models;

public class Room
{
    public string Code { get; set; } = "";
    public string HostId { get; set; } = "";
    public GamePhase Phase { get; set; } = GamePhase.Lobby;
    public GameSettings Settings { get; set; } = new();
    public List<Player> Players { get; set; } = [];
    public List<(string Word, string OwnerId)> WordPool { get; set; } = [];
    public TurnState? CurrentTurn { get; set; }
    public List<string> TurnOrder { get; set; } = [];
    public int TurnOrderIndex { get; set; } = 0;
    public CancellationTokenSource? TurnCts { get; set; }
    public HashSet<string> UsedWords { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public readonly object Lock = new();
}
