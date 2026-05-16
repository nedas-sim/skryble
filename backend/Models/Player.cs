namespace Skryble.Api.Models;

public class Player
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public int Score { get; set; } = 0;
    public List<string> SubmittedWords { get; set; } = [];
    public bool HasSubmittedWords { get; set; } = false;
    public bool HasGuessedCorrectly { get; set; } = false;
    public bool IsConnected { get; set; } = true;
}
