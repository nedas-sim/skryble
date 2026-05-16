namespace Skryble.Api.Models;

public class GameSettings
{
    public int Rounds { get; set; } = 3;
    public int TurnDuration { get; set; } = 80;
    public int WordsPerPlayer { get; set; } = 3;
}
