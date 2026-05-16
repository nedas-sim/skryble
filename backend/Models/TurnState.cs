namespace Skryble.Api.Models;

public class TurnState
{
    public string DrawerId { get; set; } = "";
    public string DrawerName { get; set; } = "";
    public string Word { get; set; } = "";
    public string WordOwnerId { get; set; } = "";
    public string Hint { get; set; } = "";
    public DateTime StartedAt { get; set; }
    public int Round { get; set; }
    public int TurnIndex { get; set; }
    public List<int> RevealedIndices { get; set; } = [];
}
