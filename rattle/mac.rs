// The same source can be checked and benchmarked on ARM using rustc.
// Only the stream adapter changes. This is not a Rattle compiler build.
#[path = "src/engine.rt"]
mod engine;
use std::io::{self, Read, Write};

fn main() -> io::Result<()> {
    let mut input = io::stdin().lock();
    let mut output = io::stdout().lock();
    let mut packet = [0; 17922];
    let mut frame = [0; 13203];
    while input.read(&mut packet[..1])? != 0 {
        input.read_exact(&mut packet[1..])?;
        engine::respond(&packet, &mut frame);
        output.write_all(&frame)?;
        output.flush()?;
    }
    Ok(())
}
